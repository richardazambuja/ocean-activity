import type { PrismaClient } from "@prisma/client";
import type { DraftLink } from "./draft-types";
import { draftLink } from "./draft-service.server";
export async function cartDraftSummaries(
  db: PrismaClient,
  shop: string,
  carts: Array<{ id: string; version: number; generation: string }>,
): Promise<
  Map<
    string,
    { draft: DraftLink | null; pending: boolean; pendingVersion: number | null }
  >
> {
  if (!carts.length) return new Map();
  const attempts = await db.cartDraftAttempt.findMany({
    where: {
      shop,
      cartId: { in: carts.map((x) => x.id) },
      expiresAt: { gt: new Date() },
    },
    orderBy: [{ cartVersion: "desc" }, { createdAt: "desc" }],
  });
  return new Map(
    carts.map((cart) => {
      const rows = attempts.filter((x) => x.cartId === cart.id);
      const success = rows.find((x) => x.stage === "SUCCESS" && x.draftId);
      const pending = rows.find(
        (x) =>
          x.generation === cart.generation &&
          ["CREATING", "UNKNOWN"].includes(x.stage),
      );
      return [
        cart.id,
        {
          draft: success ? draftLink(success, cart) : null,
          pending: !!pending,
          pendingVersion: pending?.cartVersion ?? null,
        },
      ];
    }),
  );
}
