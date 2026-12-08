import { randomUUID } from "node:crypto";
import type { PersistentCart } from "@prisma/client";
import {
  CartError,
  contentHash,
  normalizeLines,
  originForSku,
  type CartLine,
  lineKey,
} from "./domain";
import {
  DRAFT_CALCULATE,
  DRAFT_CONTEXT_QUERY,
  DRAFT_VARIANTS_QUERY,
} from "./draft-queries.server";
import type { DraftAddress, DraftInput, DraftPreview } from "./draft-types";
export type DraftAdmin = {
  graphql: (
    query: string,
    options: { variables: Record<string, unknown> },
  ) => Promise<Response>;
};
export type Purchasing = {
  company?: { id: string };
  location?: { id: string };
  contact?: { id: string };
};
export type NativeDraft = {
  id: string;
  name: string;
  purchasingEntity?: Purchasing;
  customAttributes?: Array<{ key: string; value: string }>;
  totalPriceSet: { presentmentMoney: { amount: string; currencyCode: string } };
};
export async function draftCall<T>(
  admin: DraftAdmin,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const response = await admin.graphql(query, { variables });
  const body = await response.json();
  if (!response.ok || body.errors?.length || !body.data)
    throw new CartError(
      503,
      "Não foi possível validar a operação na Shopify. Tente a consulta novamente.",
    );
  return body.data as T;
}
export function cents(value: string) {
  if (!/^\d+(\.\d+)?$/.test(value))
    throw new CartError(503, "Valor monetário inválido na Shopify");
  const [integer, fraction = ""] = value.split(".");
  if (fraction.slice(2).replace(/0/g, ""))
    throw new CartError(422, "Precisão monetária incompatível com BRL");
  const amount = Number(
    BigInt(integer) * 100n + BigInt((fraction + "00").slice(0, 2)),
  );
  if (!Number.isSafeInteger(amount))
    throw new CartError(422, "Valor fora do limite suportado");
  return amount;
}
type CompanyAddress = {
  address1: string;
  address2?: string;
  city?: string;
  countryCode: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  zip?: string;
  zoneCode?: string;
  companyName?: string;
};
function address(
  value: CompanyAddress | null | undefined,
  label: string,
): DraftAddress {
  if (
    !value?.address1?.trim() ||
    !value.city?.trim() ||
    !value.countryCode ||
    (value.countryCode === "BR" && !value.zip?.trim())
  )
    throw new CartError(
      422,
      `Endereço de ${label} incompleto no local B2B. Corrija o cadastro na Shopify antes de gerar o rascunho.`,
    );
  const result: DraftAddress = {};
  for (const [key, target] of Object.entries({
    address1: "address1",
    address2: "address2",
    city: "city",
    countryCode: "countryCode",
    firstName: "firstName",
    lastName: "lastName",
    phone: "phone",
    zip: "zip",
    zoneCode: "provinceCode",
    companyName: "company",
  })) {
    const text = value[key as keyof CompanyAddress];
    if (text) result[target] = text;
  }
  return result;
}
export async function commercialPreview(
  admin: DraftAdmin,
  cart: PersistentCart,
): Promise<DraftPreview> {
  const stored = JSON.parse(cart.itemsJson) as CartLine[];
  const normalized = normalizeLines(stored);
  if (contentHash(normalized) !== cart.contentHash)
    throw new CartError(
      409,
      "O conteúdo salvo está inconsistente. Atualize o carrinho antes de gerar o rascunho.",
    );
  if (!normalized.length || normalized.length > 499)
    throw new CartError(
      422,
      "O rascunho precisa conter de 1 a 499 linhas. Nenhum produto será omitido.",
    );
  if (normalized.some((x) => x.sellingPlan))
    throw new CartError(
      422,
      "Este carrinho contém plano de assinatura. Revise-o manualmente na Shopify; nenhum plano será descartado.",
    );
  if (
    cart.companyLinkStatus !== "VERIFIED" ||
    !/^\d+$/.test(cart.companyId) ||
    !/^\d+$/.test(cart.companyLocationId)
  )
    throw new CartError(
      422,
      "Confirme o vínculo entre empresa, local B2B e comprador antes de gerar o rascunho.",
    );
  const companyId = `gid://shopify/Company/${cart.companyId}`,
    locationId = `gid://shopify/CompanyLocation/${cart.companyLocationId}`;
  const context = await draftCall<{
    customer: {
      id: string;
      displayName: string;
      companyContactProfiles: Array<{
        id: string;
        company: { id: string; name: string };
        roleAssignments: { nodes: Array<{ companyLocation: { id: string } }> };
      }>;
    } | null;
    companyLocation: {
      id: string;
      name: string;
      company: { id: string };
      billingAddress: CompanyAddress | null;
      shippingAddress: CompanyAddress | null;
    } | null;
  }>(admin, DRAFT_CONTEXT_QUERY, {
    customer: `gid://shopify/Customer/${cart.customerId}`,
    location: locationId,
    locationQuery: `company_location_id:${cart.companyLocationId}`,
  });
  const profiles =
    context.customer?.companyContactProfiles.filter(
      (p) =>
        p.company.id === companyId &&
        p.roleAssignments.nodes.some(
          (r) => r.companyLocation.id === locationId,
        ),
    ) ?? [];
  if (
    !context.customer ||
    context.customer.id !== `gid://shopify/Customer/${cart.customerId}` ||
    profiles.length !== 1 ||
    !context.companyLocation ||
    context.companyLocation.id !== locationId ||
    context.companyLocation.company.id !== companyId
  )
    throw new CartError(
      422,
      "O comprador não está autorizado para a empresa/local B2B salvo. Revise o vínculo na Shopify.",
    );
  const profile = profiles[0],
    location = context.companyLocation;
  const billingAddress = address(location.billingAddress, "faturamento"),
    shippingAddress = address(location.shippingAddress, "entrega");
  type Variant = {
    id: string;
    title: string;
    sku: string | null;
    availableForSale: boolean;
    inventoryQuantity: number | null;
    inventoryPolicy: string;
    inventoryItem: { tracked: boolean };
    product: { id: string; title: string; status: string };
  };
  const variants = new Map<string, Variant>();
  const ids = [
    ...new Set(
      normalized.map((x) => `gid://shopify/ProductVariant/${x.variantId}`),
    ),
  ];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const result = await draftCall<{ nodes: Array<Variant | null> }>(
      admin,
      DRAFT_VARIANTS_QUERY,
      { ids: ids.slice(offset, offset + 100) },
    );
    for (const variant of result.nodes)
      if (variant) variants.set(variant.id, variant);
  }
  const warnings: string[] = [],
    blockers: string[] = [];
  const requested = new Map<string, number>();
  for (const line of normalized)
    requested.set(
      line.variantId,
      (requested.get(line.variantId) ?? 0) + line.quantity,
    );
  for (const [id, quantity] of requested) {
    const variant = variants.get(`gid://shopify/ProductVariant/${id}`);
    if (
      !variant ||
      variant.product.status !== "ACTIVE" ||
      !variant.availableForSale
    ) {
      blockers.push(
        `Variante #${id} removida, inativa ou indisponível para venda.`,
      );
      continue;
    }
    if (variant.inventoryItem.tracked) {
      if (variant.inventoryQuantity == null)
        blockers.push(
          `Não foi possível verificar o estoque da variante #${id}.`,
        );
      else if (variant.inventoryQuantity < quantity) {
        const message = `Estoque da variante ${variant.sku || "#" + id}: ${variant.inventoryQuantity}; quantidade solicitada: ${quantity}.`;
        if (variant.inventoryPolicy === "CONTINUE")
          warnings.push(
            message +
              " A política nativa permite venda sem estoque; revise antes de finalizar.",
          );
        else blockers.push(message);
      }
    }
  }
  if (blockers.length) throw new CartError(422, blockers.join(" "));
  const input: DraftInput = {
    purchasingEntity: {
      purchasingCompany: {
        companyId,
        companyLocationId: locationId,
        companyContactId: profile.id,
      },
    },
    billingAddress,
    shippingAddress,
    lineItems: normalized.map((line) => ({
      variantId: `gid://shopify/ProductVariant/${line.variantId}`,
      quantity: line.quantity,
      uuid: randomUUID(),
      customAttributes: Object.entries(line.properties).map(([key, value]) => ({
        key,
        value,
      })),
    })),
    presentmentCurrencyCode: "BRL",
    acceptAutomaticDiscounts: false,
    discountCodes: [],
    visibleToCustomer: false,
    reserveInventoryUntil: null,
  };
  type Calculated = {
    purchasingEntity: Purchasing;
    totalPriceSet: NativeDraft["totalPriceSet"];
    totalDiscountsSet: NativeDraft["totalPriceSet"];
    lineItems: Array<{
      uuid: string;
      quantity: number;
      variant: { id: string } | null;
      originalUnitPriceSet: NativeDraft["totalPriceSet"];
    }>;
    alerts: Array<{ title: string; severity: string }>;
    warnings: Array<{ message: string }>;
  };
  const calculation = await draftCall<{
    draftOrderCalculate: {
      calculatedDraftOrder: Calculated | null;
      userErrors: Array<{ message: string }>;
    };
  }>(admin, DRAFT_CALCULATE, { input });
  const payload = calculation.draftOrderCalculate;
  if (payload.userErrors.length || !payload.calculatedDraftOrder)
    throw new CartError(
      422,
      payload.userErrors.map((x) => x.message).join(" ") ||
        "A Shopify não conseguiu calcular o rascunho.",
    );
  const calculated = payload.calculatedDraftOrder;
  const purchase = calculated.purchasingEntity;
  if (
    purchase.company?.id !== companyId ||
    purchase.location?.id !== locationId ||
    purchase.contact?.id !== profile.id
  )
    throw new CartError(
      503,
      "A Shopify retornou um contexto de compra diferente. Rascunho bloqueado.",
    );
  if (calculated.totalPriceSet.presentmentMoney.currencyCode !== cart.currency)
    throw new CartError(
      422,
      "A moeda B2B difere da moeda do carrinho. Revise antes de criar.",
    );
  if (cents(calculated.totalDiscountsSet.presentmentMoney.amount) !== 0)
    throw new CartError(
      422,
      "A Shopify retornou um desconto não solicitado. Revise o cálculo antes de criar o rascunho.",
    );
  for (const alert of calculated.alerts ?? []) {
    if (["ERROR", "CRITICAL"].includes(alert.severity))
      blockers.push(alert.title);
    else warnings.push(alert.title);
  }
  warnings.push(...(calculated.warnings ?? []).map((x) => x.message));
  if (blockers.length) throw new CartError(422, blockers.join(" "));
  if (calculated.lineItems.length !== normalized.length)
    throw new CartError(
      422,
      "A Shopify transformou a composição do carrinho. Revise bundles/linhas manualmente; nenhum produto será descartado.",
    );
  const lines = normalized.map((line, index) => {
    const variant = variants.get(
      `gid://shopify/ProductVariant/${line.variantId}`,
    )!;
    const priced = calculated.lineItems.find(
      (x) => x.uuid === input.lineItems[index].uuid,
    );
    if (
      !priced ||
      priced.variant?.id !== variant.id ||
      priced.quantity !== line.quantity ||
      priced.originalUnitPriceSet.presentmentMoney.currencyCode !==
        cart.currency
    )
      throw new CartError(
        503,
        "As linhas calculadas não correspondem ao carrinho completo.",
      );
    const currentPrice = cents(
      priced.originalUnitPriceSet.presentmentMoney.amount,
    );
    const previous = stored.find((x) => lineKey(x) === lineKey(line))?.price;
    if (previous == null)
      throw new CartError(
        422,
        "Há produto sem preço salvo para comparação comercial.",
      );
    if (currentPrice !== previous)
      warnings.push(
        `Preço de ${variant.sku || "#" + line.variantId}: salvo R$ ${(previous / 100).toFixed(2)}; B2B vigente R$ ${(currentPrice / 100).toFixed(2)}.`,
      );
    return {
      variantId: variant.id,
      productId: variant.product.id,
      sku: variant.sku ?? "",
      title: variant.product.title,
      quantity: line.quantity,
      savedPrice: previous,
      currentPrice,
      inventory: variant.inventoryQuantity,
      tracked: variant.inventoryItem.tracked,
      origin: originForSku(variant.sku),
    };
  });
  warnings.push(
    "Frete ainda não definido. Revisar frete, regras de pedido mínimo, condições de pagamento e tributos antes de finalizar na Shopify.",
    "A verificação de estoque é pontual e global; não há reserva. Revisar disponibilidade e atendimento logístico antes de finalizar.",
  );
  return {
    cartId: cart.id,
    cartVersion: cart.version,
    generation: cart.generation,
    contentHash: cart.contentHash,
    company: profile.company.name,
    companyLocation: location.name,
    buyer: context.customer.displayName,
    models: new Set(lines.map((x) => x.variantId)).size,
    pieces: normalized.reduce((n, x) => n + x.quantity, 0),
    savedTotal: cart.total,
    total: cents(calculated.totalPriceSet.presentmentMoney.amount),
    currency: "BRL",
    lines,
    billingAddress,
    shippingAddress,
    warnings: [...new Set(warnings)],
    blockers,
    input,
  };
}
