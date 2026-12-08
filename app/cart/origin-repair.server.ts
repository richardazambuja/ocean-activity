import type { PrismaClient } from "@prisma/client";
import { normalizeLines, totals, type CartLine } from "./domain";
import { originForSku } from "./origin";

export async function repairCartOrigins(
  db: PrismaClient,
  shop: string,
  apply = false,
) {
  let after: string | undefined;
  const result = {
    reviewed: 0,
    needsChanges: 0,
    updated: 0,
    conflicts: 0,
    invalidRows: 0,
    inconsistentTotals: 0,
    mixedCarts: 0,
    unidentifiedLines: 0,
  };
  for (;;) {
    const carts = await db.persistentCart.findMany({
      where: {
        shop,
        expiresAt: { gt: new Date() },
        ...(after ? { id: { gt: after } } : {}),
      },
      orderBy: { id: "asc" },
      take: 25,
    });
    if (!carts.length) return result;
    for (const cart of carts) {
      result.reviewed++;
      let items: CartLine[],
        classified: CartLine[],
        computed: ReturnType<typeof totals>;
      try {
        items = JSON.parse(cart.itemsJson) as CartLine[];
        normalizeLines(items);
        classified = items.map((item) => ({
          ...item,
          origin: originForSku(item.sku),
        }));
        computed = totals(classified);
      } catch {
        result.invalidRows++;
        continue;
      }
      if (computed.total !== cart.total) {
        result.inconsistentTotals++;
        continue;
      }
      if (
        classified.some((x) => x.origin === "BRAZIL") &&
        classified.some((x) => x.origin === "CHINA")
      )
        result.mixedCarts++;
      result.unidentifiedLines += classified.filter(
        (x) => x.origin === "UNKNOWN",
      ).length;
      const changed =
        items.some((item, index) => item.origin !== classified[index].origin) ||
        computed.brazilTotal !== cart.brazilTotal ||
        computed.chinaTotal !== cart.chinaTotal;
      if (!changed) continue;
      result.needsChanges++;
      if (!apply) continue;
      // CAS protects concurrent product/metadata updates. Only commercial classification changes.
      const update = await db.persistentCart.updateMany({
        where: {
          id: cart.id,
          shop,
          version: cart.version,
          itemsJson: cart.itemsJson,
          brazilTotal: cart.brazilTotal,
          chinaTotal: cart.chinaTotal,
          expiresAt: { gt: new Date() },
        },
        data: {
          itemsJson: JSON.stringify(classified),
          brazilTotal: computed.brazilTotal,
          chinaTotal: computed.chinaTotal,
        },
      });
      if (update.count) result.updated++;
      else result.conflicts++;
    }
    after = carts[carts.length - 1].id;
  }
}
