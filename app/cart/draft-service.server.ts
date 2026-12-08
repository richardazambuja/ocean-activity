import { randomUUID } from "node:crypto";
import type {
  PrismaClient,
  CartDraftAttempt,
  PersistentCart,
} from "@prisma/client";
import { CartError, hash } from "./domain";
import {
  checkCartStorage,
  lockCartControl,
  storageUsage,
  type StorageProbe,
} from "./control.server";
import {
  commercialPreview,
  draftCall,
  cents,
  type DraftAdmin,
  type NativeDraft,
} from "./draft-commerce.server";
import { DRAFT_CREATE, DRAFT_FIND } from "./draft-queries.server";
import type { DraftActionResult, DraftPreview, DraftLink } from "./draft-types";
const PREVIEW_MS = 5 * 60000;
export function draftFingerprint(preview: DraftPreview) {
  return hash(
    JSON.stringify({
      ...preview,
      input: {
        ...preview.input,
        lineItems: preview.input.lineItems.map(
          ({ variantId, quantity, customAttributes }) => ({
            variantId,
            quantity,
            customAttributes,
          }),
        ),
      },
    }),
  );
}
export function draftLink(
  row: CartDraftAttempt,
  cart: Pick<PersistentCart, "version" | "generation">,
): DraftLink {
  if (!row.draftId || !/^gid:\/\/shopify\/DraftOrder\/\d+$/.test(row.draftId))
    throw new CartError(409, "Referência do rascunho ainda não confirmada");
  return {
    id: row.draftId,
    name: row.draftName || row.draftId.split("/").pop()!,
    url: `https://admin.shopify.com/store/${row.shop.replace(/\.myshopify\.com$/, "")}/draft_orders/${row.draftId.split("/").pop()}`,
    cartVersion: row.cartVersion,
    hasChanges:
      cart.version !== row.cartVersion || cart.generation !== row.generation,
    message: row.message,
  };
}
export class CartDraftService {
  constructor(
    private db: PrismaClient,
    private probe: StorageProbe = storageUsage,
  ) {}
  private async cart(shop: string, cartId: string, version: number) {
    const cart = await this.db.persistentCart.findFirst({
      where: { id: cartId, shop, expiresAt: { gt: new Date() } },
    });
    if (!cart) throw new CartError(404, "Carrinho não encontrado ou vencido");
    if (cart.version !== version)
      throw new CartError(
        409,
        "O carrinho mudou. Abra novamente a confirmação com a versão atual.",
      );
    if (cart.status !== "ACTIVE" || cart.pieces < 1)
      throw new CartError(
        422,
        "Somente carrinhos com produtos e dentro da retenção podem gerar rascunhos",
      );
    return cart;
  }
  private key(cart: PersistentCart) {
    return {
      shop: cart.shop,
      cartId: cart.id,
      generation: cart.generation,
      cartVersion: cart.version,
    };
  }
  async preview(
    shop: string,
    cartId: string,
    version: number,
    actorId: string,
    admin: DraftAdmin,
  ): Promise<DraftActionResult> {
    const cart = await this.cart(shop, cartId, version);
    const key = this.key(cart);
    const existing = await this.db.cartDraftAttempt.findUnique({
      where: { shop_cartId_generation_cartVersion: key },
    });
    if (existing?.stage === "SUCCESS")
      return {
        kind: "success",
        draft: draftLink(existing, cart),
        message: "Esta versão já possui um rascunho. Nenhum novo foi criado.",
      };
    const unresolved = await this.db.cartDraftAttempt.findFirst({
      where: { shop, cartId, stage: { in: ["CREATING", "UNKNOWN"] } },
    });
    if (unresolved)
      return {
        kind: "pending",
        message:
          "Há uma criação em andamento ou com resultado incerto. Use VERIFICAR RASCUNHO; não haverá nova criação automática.",
      };
    const preview = await commercialPreview(admin, cart);
    const previewKey = randomUUID(),
      previewHash = draftFingerprint(preview);
    const result = await this.db.$transaction(async (tx) => {
      await lockCartControl(tx, shop);
      const current = await tx.persistentCart.findFirst({
        where: {
          id: cartId,
          shop,
          version,
          contentHash: cart.contentHash,
          expiresAt: { gt: new Date() },
        },
      });
      if (!current)
        throw new CartError(409, "Carrinho alterado durante a validação");
      if (
        (
          await checkCartStorage(
            tx,
            shop,
            Buffer.byteLength(JSON.stringify(preview)) * 3 + 32768,
            this.probe,
          )
        ).blocked
      )
        return false;
      const data = {
        ...key,
        customerId: cart.customerId,
        contentHash: cart.contentHash,
        actorId,
        previewKey,
        previewHash,
        previewJson: JSON.stringify(preview),
        previewExpiresAt: new Date(Date.now() + PREVIEW_MS),
        expiresAt: current.expiresAt,
        stage: "PREVIEW",
        message: "",
      };
      if (!existing) await tx.cartDraftAttempt.create({ data });
      else {
        const update = await tx.cartDraftAttempt.updateMany({
          where: { id: existing.id, stage: { in: ["PREVIEW", "FAILED"] } },
          data,
        });
        if (update.count !== 1)
          throw new CartError(
            409,
            "Outra operação já está processando este rascunho",
          );
      }
      return true;
    });
    if (!result)
      throw new CartError(
        503,
        "Rascunhos bloqueados pelo limite preventivo de armazenamento",
      );
    return { kind: "preview", preview, previewKey };
  }
  async create(
    shop: string,
    cartId: string,
    version: number,
    actorId: string,
    previewKey: string,
    acknowledged: boolean,
    admin: DraftAdmin,
  ): Promise<DraftActionResult> {
    const cart = await this.cart(shop, cartId, version),
      key = this.key(cart);
    const attempt = await this.db.cartDraftAttempt.findUnique({
      where: { shop_cartId_generation_cartVersion: key },
    });
    if (attempt?.stage === "SUCCESS")
      return {
        kind: "success",
        draft: draftLink(attempt, cart),
        message: "Esta versão já possui um rascunho. Nenhum novo foi criado.",
      };
    const unresolved = await this.db.cartDraftAttempt.findFirst({
      where: { shop, cartId, stage: { in: ["CREATING", "UNKNOWN"] } },
    });
    if (unresolved)
      return {
        kind: "pending",
        message:
          "Resultado em andamento/incerto. Verifique a referência na Shopify antes de qualquer nova tentativa.",
      };
    if (
      !attempt ||
      attempt.stage !== "PREVIEW" ||
      attempt.actorId !== actorId ||
      attempt.previewKey !== previewKey ||
      attempt.previewExpiresAt <= new Date()
    )
      throw new CartError(
        409,
        "Confirmação ausente, vencida ou de outro administrador. Valide o carrinho novamente.",
      );
    if (!acknowledged)
      throw new CartError(
        422,
        "Confirme os valores e as pendências comerciais antes de criar o rascunho",
      );
    const fresh = await commercialPreview(admin, cart);
    if (draftFingerprint(fresh) !== attempt.previewHash) {
      return this.preview(shop, cartId, version, actorId, admin).then(
        (result) =>
          result.kind === "preview"
            ? {
                ...result,
                message:
                  "Preços, endereços, estoque ou condições mudaram. Revise e confirme novamente.",
              }
            : result,
      );
    }
    const claimed = await this.db.$transaction(async (tx) => {
      await lockCartControl(tx, shop);
      const current = await tx.persistentCart.findFirst({
        where: {
          id: cartId,
          shop,
          version,
          contentHash: cart.contentHash,
          expiresAt: { gt: new Date() },
        },
      });
      if (!current)
        throw new CartError(
          409,
          "O cliente alterou o carrinho antes da criação",
        );
      if ((await checkCartStorage(tx, shop, 16384, this.probe)).blocked)
        return false;
      const result = await tx.cartDraftAttempt.updateMany({
        where: {
          id: attempt.id,
          stage: "PREVIEW",
          previewKey,
          actorId,
          previewExpiresAt: { gt: new Date() },
        },
        data: {
          stage: "CREATING",
          message: "Aguardando resposta da Shopify",
          previewJson: JSON.stringify(fresh),
        },
      });
      if (result.count !== 1)
        throw new CartError(409, "Esta versão já está sendo processada");
      return true;
    });
    if (!claimed)
      throw new CartError(
        503,
        "Rascunhos bloqueados pelo limite preventivo de armazenamento",
      );
    const marker = `ocean-cart-${attempt.id}`;
    const input = {
      ...fresh.input,
      tags: [marker],
      customAttributes: [
        { key: "_ocean_cart_attempt", value: attempt.id },
        { key: "_ocean_cart_version", value: String(version) },
      ],
      note: `Ocean Activity: carrinho ${cart.id}, versão ${version}. Rascunho para revisão comercial. Frete e pedido mínimo pendentes de conferência. Nenhuma cobrança, notificação ou reserva solicitada.`,
    };
    try {
      const data = await draftCall<{
        draftOrderCreate: {
          draftOrder: NativeDraft | null;
          userErrors: Array<{ message: string }>;
        };
      }>(admin, DRAFT_CREATE, { input });
      const payload = data.draftOrderCreate;
      if (payload.userErrors.length && !payload.draftOrder) {
        await this.db.cartDraftAttempt.updateMany({
          where: { id: attempt.id, stage: "CREATING" },
          data: {
            stage: "FAILED",
            message:
              "A Shopify recusou a criação; valide novamente antes de tentar.",
          },
        });
        throw new CartError(
          422,
          payload.userErrors.map((x) => x.message).join(" "),
        );
      }
      if (!payload.draftOrder || payload.userErrors.length)
        throw new Error("Resposta de criação incompleta");
      return await this.record(attempt, cart, payload.draftOrder, fresh);
    } catch (error) {
      const row = await this.db.cartDraftAttempt
        .findUnique({ where: { id: attempt.id } })
        .catch(() => null);
      if (row?.stage === "FAILED") throw error;
      await this.db.cartDraftAttempt
        .updateMany({
          where: { id: attempt.id, stage: "CREATING" },
          data: {
            stage: "UNKNOWN",
            message:
              "Resultado da criação incerto. Não repetir a mutation; verificar pelo identificador de correlação.",
          },
        })
        .catch(() => {});
      return {
        kind: "pending",
        message:
          "A resposta da Shopify não pôde ser confirmada. Para evitar duplicidade, a criação está bloqueada nesta versão. Use VERIFICAR RASCUNHO.",
      };
    }
  }
  private async record(
    attempt: CartDraftAttempt,
    cart: PersistentCart,
    native: NativeDraft,
    preview: DraftPreview,
  ): Promise<DraftActionResult> {
    const expected = preview.input.purchasingEntity.purchasingCompany,
      purchase = native.purchasingEntity;
    if (
      !/^gid:\/\/shopify\/DraftOrder\/\d+$/.test(native.id) ||
      !native.name ||
      purchase?.company?.id !== expected.companyId ||
      purchase.location?.id !== expected.companyLocationId ||
      purchase.contact?.id !== expected.companyContactId
    )
      throw new CartError(
        409,
        "Referência/contexto do rascunho divergente. Revise manualmente na Shopify.",
      );
    if (
      !native.customAttributes?.some(
        (x) => x.key === "_ocean_cart_attempt" && x.value === attempt.id,
      ) ||
      !native.customAttributes?.some(
        (x) =>
          x.key === "_ocean_cart_version" &&
          x.value === String(attempt.cartVersion),
      )
    )
      throw new CartError(409, "Correlação do rascunho não confirmada");
    const money = native.totalPriceSet.presentmentMoney;
    let total: number | null = null;
    try {
      const value = cents(money.amount);
      if (value <= 2147483647) total = value;
    } catch {
      /* Keep the confirmed native reference for manual review. */
    }
    const message =
      total === null ||
      money.currencyCode !== preview.currency ||
      total !== preview.total
        ? "O total final do rascunho difere da última validação ou não pôde ser representado. Revisão comercial obrigatória na Shopify."
        : "Revisar frete, estoque, pedido mínimo e condições comerciais antes de finalizar na Shopify.";
    await this.db.cartDraftAttempt.updateMany({
      where: { id: attempt.id, stage: { in: ["CREATING", "UNKNOWN"] } },
      data: {
        stage: "SUCCESS",
        draftId: native.id,
        draftName: native.name,
        draftTotal: total,
        message,
        previewJson: "",
      },
    });
    const saved = await this.db.cartDraftAttempt.findUniqueOrThrow({
      where: { id: attempt.id },
    });
    const current = await this.db.persistentCart.findUnique({
      where: { id: cart.id },
    });
    return {
      kind: "success",
      draft: draftLink(saved, current ?? cart),
      message:
        "Rascunho gerado na Shopify. Nenhuma venda foi concluída, cobrança enviada ou reserva solicitada.",
    };
  }
  async reconcile(
    shop: string,
    cartId: string,
    version: number,
    admin: DraftAdmin,
  ): Promise<DraftActionResult> {
    const cart = await this.db.persistentCart.findFirst({
      where: { id: cartId, shop, expiresAt: { gt: new Date() } },
    });
    if (!cart) throw new CartError(404, "Carrinho não encontrado ou vencido");
    const attempt = await this.db.cartDraftAttempt.findUnique({
      where: {
        shop_cartId_generation_cartVersion: {
          ...this.key(cart),
          cartVersion: version,
        },
      },
    });
    if (!attempt)
      throw new CartError(
        404,
        "Não há tentativa de criação registrada para esta versão",
      );
    if (attempt.stage === "SUCCESS")
      return {
        kind: "success",
        draft: draftLink(attempt, cart),
        message: "Rascunho já confirmado.",
      };
    if (!["UNKNOWN", "CREATING"].includes(attempt.stage))
      throw new CartError(409, "Não há criação incerta para verificar");
    const data = await draftCall<{ draftOrders: { nodes: NativeDraft[] } }>(
      admin,
      DRAFT_FIND,
      { query: `tag:ocean-cart-${attempt.id}` },
    );
    if (data.draftOrders.nodes.length !== 1)
      return {
        kind: "pending",
        message:
          "A Shopify ainda não retornou uma referência única. A criação continua bloqueada para evitar duplicidade; revise os rascunhos no admin.",
      };
    return this.record(
      attempt,
      cart,
      data.draftOrders.nodes[0],
      JSON.parse(attempt.previewJson) as DraftPreview,
    );
  }
}
