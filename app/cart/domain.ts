import { createHash } from "node:crypto";
import { originForSku } from "./origin";
export { originForSku };

export const RETENTION_DAYS = 7;
export const RETENTION_MS = RETENTION_DAYS * 86400000;
export class CartError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export type CartLine = {
  variantId: string;
  quantity: number;
  properties: Record<string, string>;
  sellingPlan: string | null;
  title?: string;
  variant?: string;
  sku?: string;
  image?: string | null;
  price?: number;
  origin?: string;
};
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function normalizeLines(input: unknown): CartLine[] {
  if (!Array.isArray(input) || input.length > 500)
    throw new CartError(400, "Carrinho inválido (máximo 500 linhas)");
  const lines = new Map<string, CartLine>();
  for (const item of input) {
    if (
      !item ||
      typeof item !== "object" ||
      !/^\d{1,20}$/.test(String(item.variantId)) ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99999
    ) {
      throw new CartError(400, "Variante ou quantidade inválida");
    }
    const properties: Record<string, string> = Object.create(null);
    if (
      item.properties != null &&
      (typeof item.properties !== "object" || Array.isArray(item.properties))
    )
      throw new CartError(400, "Propriedades inválidas");
    const entries = Object.entries(item.properties ?? {});
    if (entries.length > 50) throw new CartError(400, "Muitas propriedades");
    for (const [key, value] of entries.sort(([a], [b]) => a.localeCompare(b))) {
      if (value == null) continue;
      const propertyValue = String(value);
      if (
        !["string", "number", "boolean"].includes(typeof value) ||
        key.length > 255 ||
        propertyValue.length > 4096
      )
        throw new CartError(400, "Propriedade inválida");
      properties[key] = propertyValue;
    }
    const sellingPlan =
      item.sellingPlan == null ? null : String(item.sellingPlan);
    if (sellingPlan && !/^\d{1,20}$/.test(sellingPlan))
      throw new CartError(400, "Plano inválido");
    const line: CartLine = {
      variantId: String(item.variantId),
      quantity: item.quantity,
      properties,
      sellingPlan,
    };
    const key = lineKey(line);
    const previous = lines.get(key);
    if (previous) {
      previous.quantity += line.quantity;
      if (previous.quantity > 99999)
        throw new CartError(400, "Quantidade inválida");
    } else lines.set(key, line);
  }
  return [...lines.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, line]) => line);
}
export function lineKey(line: CartLine) {
  return JSON.stringify([
    line.variantId,
    Object.entries(line.properties).sort(([a], [b]) => a.localeCompare(b)),
    line.sellingPlan,
  ]);
}
export function contentHash(lines: CartLine[]) {
  return hash(JSON.stringify(normalizeLines(lines)));
}
// Retention follows product/quantity movement; presentation and line metadata do not extend it.
export function productQuantitiesHash(input: CartLine[]) {
  const quantities = new Map<string, number>();
  for (const line of normalizeLines(input))
    quantities.set(
      line.variantId,
      (quantities.get(line.variantId) ?? 0) + line.quantity,
    );
  return hash(
    JSON.stringify([...quantities].sort(([a], [b]) => a.localeCompare(b))),
  );
}
export function totals(lines: CartLine[]) {
  let total = 0,
    brazilTotal = 0,
    chinaTotal = 0,
    pieces = 0;
  for (const line of lines) {
    const value = (line.price ?? 0) * line.quantity;
    if (!Number.isSafeInteger(value) || value < 0)
      throw new CartError(400, "Valor inválido");
    total += value;
    pieces += line.quantity;
    const origin = originForSku(line.sku);
    if (origin === "CHINA") chinaTotal += value;
    if (origin === "BRAZIL") brazilTotal += value;
  }
  if (!Number.isSafeInteger(total)) throw new CartError(400, "Total inválido");
  return {
    total,
    brazilTotal,
    chinaTotal,
    pieces,
    models: new Set(lines.map((x) => x.variantId)).size,
  };
}
export function verifyProxyIdentity(
  url: URL,
  sessionShop: string | undefined,
  targetShop: string | undefined,
  now = Date.now(),
) {
  // The Shopify SDK must verify the proxy signature before this function is called.
  for (const key of ["shop", "logged_in_customer_id", "timestamp"]) {
    if (url.searchParams.getAll(key).length !== 1)
      throw new CartError(401, "Identidade ambígua");
  }
  const shop = url.searchParams.get("shop")!;
  const customerId = url.searchParams.get("logged_in_customer_id")!;
  const timestamp = Number(url.searchParams.get("timestamp"));
  if (
    !targetShop ||
    shop !== targetShop ||
    shop !== sessionShop ||
    !/^\d{1,20}$/.test(customerId) ||
    !Number.isSafeInteger(timestamp) ||
    Math.abs(now / 1000 - timestamp) > 300
  )
    throw new CartError(401, "Identidade inválida ou expirada");
  return { shop, customerId };
}
