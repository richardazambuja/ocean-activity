import { randomUUID } from "node:crypto";
import type { PrismaClient, PersistentCart } from "@prisma/client";
import {
  cartSavingEnabled,
  checkCartStorage,
  lockCartControl,
  storageUsage,
  type StorageProbe,
} from "./control.server";
import {
  CartError,
  contentHash,
  hash,
  normalizeLines,
  originForSku,
  productQuantitiesHash,
  RETENTION_MS,
  totals,
  type CartLine,
} from "./domain";
import type { B2BContext } from "./shopify-data.server";
export type CartOwner = {
  shop: string;
  customerId: string;
  companyId: string;
  companyLocationId: string;
};
export function cartSearch(
  input: {
    customerId: string;
    customerName: string;
    companyName: string;
    companyId: string;
    companyLocationName: string;
    companyLocationId: string;
  },
  lines: CartLine[],
) {
  return [
    input.customerId,
    input.customerName,
    input.companyName,
    input.companyId,
    input.companyLocationName,
    input.companyLocationId,
    ...lines.map((x) => x.sku ?? ""),
  ]
    .join(" ")
    .toLocaleLowerCase("pt-BR");
}
// Storefront receives version and fingerprint only. Saved products are administrative data.
export function publicCart(cart: PersistentCart | null) {
  return {
    version: cart?.version ?? 0,
    status: cart && cart.expiresAt > new Date() ? cart.status : "EMPTY",
    contentHash:
      cart && cart.expiresAt > new Date() ? cart.contentHash : contentHash([]),
    pieces: cart && cart.expiresAt > new Date() ? cart.pieces : 0,
  };
}
export class CartStore {
  constructor(
    private db: PrismaClient,
    private probe: StorageProbe = storageUsage,
  ) {}
  async read(owner: CartOwner) {
    return this.db.persistentCart.findUnique({
      where: { shop_companyId_companyLocationId_customerId: owner },
    });
  }
  async write(
    input: CartOwner &
      B2BContext & {
        baseVersion: number;
        mutationId: string;
        lines: CartLine[];
        currency: string;
      },
  ) {
    if (
      !Number.isSafeInteger(input.baseVersion) ||
      input.baseVersion < 0 ||
      !/^[\w-]{16,100}$/.test(input.mutationId) ||
      input.currency !== "BRL" ||
      !/^\d{1,20}$/.test(input.companyId) ||
      !/^\d{1,20}$/.test(input.companyLocationId)
    )
      throw new CartError(400, "Requisição de carrinho inválida");
    const owner = {
      shop: input.shop,
      customerId: input.customerId,
      companyId: input.companyId,
      companyLocationId: input.companyLocationId,
    };
    const lines = normalizeLines(input.lines),
      fingerprint = contentHash(lines);
    const requestHash = hash(
      JSON.stringify([owner, input.baseVersion, fingerprint, input.currency]),
    );
    const now = new Date(),
      expiresAt = new Date(+now + RETENTION_MS);
    try {
      const result = await this.db.$transaction(async (tx) => {
        await lockCartControl(tx, input.shop);
        if (!(await cartSavingEnabled(tx, input.shop)))
          throw new CartError(503, "Novos salvamentos desativados pela loja");
        const receiptKey = {
          shop: input.shop,
          customerId: input.customerId,
          mutationId: input.mutationId,
        };
        const receipt = await tx.cartMutation.findUnique({
          where: { shop_customerId_mutationId: receiptKey },
        });
        let cart = await tx.persistentCart.findUnique({
          where: { shop_companyId_companyLocationId_customerId: owner },
        });
        if (receipt) {
          if (receipt.requestHash !== requestHash)
            throw new CartError(409, "Identificador de operação reutilizado");
          return { ...publicCart(cart), replayed: true };
        }
        if ((cart?.version ?? 0) !== input.baseVersion)
          throw new CartError(
            409,
            "Carrinho alterado; atualize antes de salvar",
          );
        if (cart && fingerprint === cart.contentHash)
          return { ...publicCart(cart), unchanged: true };
        // Empty initial browsers must never erase an administrative snapshot.
        if (!cart && !lines.length) return publicCart(null);
        const classifiedLines = input.lines.map((line) => ({
          ...line,
          origin: originForSku(line.sku),
        }));
        const itemsJson = JSON.stringify(classifiedLines);
        // Check the physical database + WAL with headroom, before any cart write.
        if (
          (
            await checkCartStorage(
              tx,
              input.shop,
              Buffer.byteLength(itemsJson) * 3 + 32768,
              this.probe,
            )
          ).blocked
        )
          return { storageBlocked: true }; // Commit the persistent stop before returning 503.
        const movementChanged =
          !cart ||
          productQuantitiesHash(lines) !==
            productQuantitiesHash(JSON.parse(cart.itemsJson));
        const data = {
          ...owner,
          itemsJson,
          contentHash: fingerprint,
          ...totals(classifiedLines),
          currency: input.currency,
          customerName: input.customerName,
          companyName: input.companyName,
          companyLocationName: input.companyLocationName,
          companyLinkStatus: "VERIFIED",
          skuSearchText: input.lines
            .map((x) => x.sku ?? "")
            .join(" ")
            .toLocaleLowerCase("pt-BR"),
          searchText: cartSearch(input, input.lines),
          status: lines.length ? "ACTIVE" : "EMPTY",
          updatedAt: movementChanged ? now : cart!.updatedAt,
          expiresAt: movementChanged ? expiresAt : cart!.expiresAt,
        };
        if (!cart)
          cart = await tx.persistentCart.create({
            data: { ...data, generation: randomUUID(), version: 1 },
          });
        else {
          const updated = await tx.persistentCart.updateMany({
            where: { id: cart.id, version: input.baseVersion },
            data: { ...data, version: { increment: 1 } },
          });
          if (updated.count !== 1)
            throw new CartError(409, "Conflito de versão");
          cart = await tx.persistentCart.findUniqueOrThrow({
            where: { id: cart.id },
          });
        }
        await tx.cartDraftAttempt.updateMany({
          where: { shop: input.shop, cartId: cart.id },
          data: { expiresAt: cart.expiresAt },
        });
        await tx.cartMutation.create({
          data: {
            ...receiptKey,
            requestHash,
            version: cart.version,
            expiresAt: cart.expiresAt,
          },
        });
        return publicCart(cart);
      });
      if ("storageBlocked" in result)
        throw new CartError(
          503,
          "Novos salvamentos interrompidos pelo limite preventivo de armazenamento",
        );
      return result;
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        ["P2002", "P2034", "P1008", "P2028"].includes(String(error.code))
      )
        throw new CartError(
          409,
          "Conflito concorrente; atualize antes de tentar novamente",
        );
      throw error;
    }
  }
  async purge(now = new Date()) {
    await this.db.$transaction([
      this.db.cartDraftAttempt.deleteMany({
        where: {
          stage: { in: ["PREVIEW", "FAILED"] },
          previewExpiresAt: { lte: now },
        },
      }),
      this.db.cartBinding.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.db.cartMutation.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.db.cartOrderReceipt.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
      this.db.persistentCart.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.db.cartLifecycle.deleteMany({ where: { expiresAt: { lte: now } } }),
      this.db.cartPrivacyRequest.deleteMany({
        where: { expiresAt: { lte: now } },
      }),
    ]);
  }
  async redact(shop: string, customerId?: string) {
    const where = { shop, ...(customerId ? { customerId } : {}) };
    await this.db.$transaction([
      this.db.cartBinding.deleteMany({ where }),
      this.db.cartMutation.deleteMany({ where }),
      this.db.cartOrderReceipt.deleteMany({ where }),
      this.db.persistentCart.deleteMany({ where }),
      this.db.cartLifecycle.deleteMany({ where }),
      this.db.cartPrivacyRequest.deleteMany({ where }),
      ...(!customerId
        ? [this.db.cartControl.deleteMany({ where: { shop } })]
        : []),
    ]);
  }
}
