import type { PrismaClient } from "@prisma/client";
import { CartError, type CartLine } from "./domain";
import { companyContexts, customerProfile } from "./shopify-data.server";
import { cartSearch } from "./store.server";
export async function repairCartCompanies(
  db: PrismaClient,
  admin: Parameters<typeof customerProfile>[0],
  shop: string,
  apply = false,
) {
  let after: string | undefined;
  const result = {
    reviewed: 0,
    wouldUpdate: 0,
    updated: 0,
    conflicts: 0,
    unresolved: 0,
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
    const profiles = new Map<
      string,
      Awaited<ReturnType<typeof customerProfile>>
    >();
    for (const cart of carts) {
      result.reviewed++;
      if (!profiles.has(cart.customerId)) {
        try {
          profiles.set(
            cart.customerId,
            await customerProfile(admin, cart.customerId),
          );
        } catch (error) {
          if (error instanceof CartError && error.status === 404) {
            result.unresolved++;
            continue;
          }
          throw error;
        }
      }
      const profile = profiles.get(cart.customerId)!;
      const contexts = companyContexts(profile);
      // A selected location on a verified row is authoritative. Never infer among several locations.
      const matching =
        cart.companyId && cart.companyLocationId
          ? contexts.filter(
              (c) =>
                c.companyId === cart.companyId &&
                c.companyLocationId === cart.companyLocationId,
            )
          : contexts;
      if (
        matching.length !== 1 ||
        profile.companyContactProfiles?.some(
          (p) => p.roleAssignments?.pageInfo?.hasNextPage,
        )
      ) {
        result.unresolved++;
        continue;
      }
      const context = matching[0];
      if (
        cart.companyId === context.companyId &&
        cart.companyLocationId === context.companyLocationId &&
        cart.companyName === context.companyName &&
        cart.companyLocationName === context.companyLocationName &&
        cart.companyLinkStatus === "VERIFIED" &&
        cart.skuSearchText
      )
        continue;
      result.wouldUpdate++;
      if (!apply) continue;
      try {
        const update = await db.persistentCart.updateMany({
          where: {
            id: cart.id,
            shop,
            version: cart.version,
            companyId: cart.companyId,
            companyLocationId: cart.companyLocationId,
          },
          data: {
            ...context,
            companyLinkStatus: "VERIFIED",
            skuSearchText: (JSON.parse(cart.itemsJson) as CartLine[])
              .map((x) => x.sku ?? "")
              .join(" ")
              .toLocaleLowerCase("pt-BR"),
            searchText: cartSearch(
              { ...cart, ...context },
              JSON.parse(cart.itemsJson) as CartLine[],
            ),
          },
        });
        if (update.count) result.updated++;
        else result.conflicts++;
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "P2002"
        )
          result.conflicts++;
        else throw error;
      }
    }
    after = carts[carts.length - 1].id;
  }
}
