export type CartOrigin = "BRAZIL" | "CHINA" | "UNKNOWN";
export type OriginFilter = "ALL" | "BRAZIL" | "CHINA";

export function originForSku(sku?: string | null): CartOrigin {
  const commercialSku = typeof sku === "string" ? sku.trim().toUpperCase() : "";
  if (!commercialSku) return "UNKNOWN";
  return commercialSku.startsWith("INST") ? "CHINA" : "BRAZIL";
}

export function filterLinesByOrigin<T extends { sku?: string | null }>(
  lines: readonly T[],
  origin: OriginFilter,
): readonly T[] {
  return origin === "ALL"
    ? lines
    : lines.filter((line) => originForSku(line.sku) === origin);
}

export const originAppearance = {
  BRAZIL: { label: "Brasil", color: "#166534", background: "#dcfce7" },
  CHINA: { label: "China", color: "#9a3412", background: "#ffedd5" },
  UNKNOWN: {
    label: "Origem não identificada",
    color: "#4b5563",
    background: "#f3f4f6",
  },
} as const;
