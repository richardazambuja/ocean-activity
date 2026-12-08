import type { Prisma, PrismaClient } from "@prisma/client";
import { cartDraftSummaries } from "./draft-summary.server";
import { CartError, RETENTION_DAYS } from "./domain";
export const INACTIVE_MS = 24 * 60 * 60 * 1000;
export function displayStatus(
  cart: { status: string; expiresAt: Date; updatedAt: Date },
  now = new Date(),
) {
  if (cart.expiresAt <= now || cart.status === "EXPIRED") return "EXPIRED";
  if (
    cart.status === "ACTIVE" &&
    cart.updatedAt.getTime() < now.getTime() - INACTIVE_MS
  )
    return "INACTIVE";
  return cart.status;
}
export async function cartReport(
  db: PrismaClient,
  shop: string,
  params: URLSearchParams,
  now = new Date(),
) {
  const page = Number(params.get("page") || "1");
  if (!Number.isInteger(page) || page < 1 || page > 10000)
    throw new CartError(400, "Página inválida");
  const active: Prisma.PersistentCartWhereInput = {
    shop,
    expiresAt: { gt: now },
    status: "ACTIVE",
    updatedAt: { gte: new Date(+now - INACTIVE_MS) },
  };
  const inactive: Prisma.PersistentCartWhereInput = {
    shop,
    expiresAt: { gt: now },
    status: "ACTIVE",
    updatedAt: { lt: new Date(+now - INACTIVE_MS) },
  };
  const where: Prisma.PersistentCartWhereInput = {
    shop,
    expiresAt: { gt: now },
  };
  const filter = params.get("status");
  if (filter === "DRAFT_GENERATED") {
    const generated = await db.cartDraftAttempt.findMany({
      where: { shop, stage: "SUCCESS", expiresAt: { gt: now } },
      select: { cartId: true },
    });
    where.id = { in: generated.map((x) => x.cartId) };
  } else if (filter === "ACTIVE") Object.assign(where, active);
  else if (filter === "INACTIVE") Object.assign(where, inactive);
  else if (filter === "EXPIRED") {
    delete where.expiresAt;
    where.OR = [{ expiresAt: { lte: now } }, { status: "EXPIRED" }];
  } else if (["EMPTY", "CONVERTED"].includes(filter || ""))
    Object.assign(where, { status: filter, expiresAt: { gt: now } });
  else if (filter) throw new CartError(400, "Status inválido");
  const search = (params.get("q") || "").trim().toLocaleLowerCase("pt-BR");
  if (search.length > 200) throw new CartError(400, "Busca muito longa");
  if (search) where.searchText = { contains: search };
  const dateRange: Prisma.DateTimeFilter = {};
  for (const [key, target] of [
    ["from", "gte"],
    ["to", "lte"],
  ] as const) {
    const value = params.get(key);
    if (value) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value))
      )
        throw new CartError(400, "Período inválido");
      dateRange[target] = new Date(
        value + (key === "from" ? "T00:00:00-03:00" : "T23:59:59.999-03:00"),
      );
    }
  }
  if (
    dateRange.gte &&
    dateRange.lte &&
    +new Date(dateRange.gte as Date) > +new Date(dateRange.lte as Date)
  )
    throw new CartError(400, "Período inválido");
  if (Object.keys(dateRange).length) where.AND = [{ updatedAt: dateRange }];
  const priceRange: Prisma.IntFilter = {};
  for (const [key, target] of [
    ["min", "gte"],
    ["max", "lte"],
  ] as const) {
    const value = params.get(key);
    if (value) {
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(value))
        throw new CartError(400, "Valor inválido");
      priceRange[target] = Math.round(Number(value) * 100);
    }
  }
  if (
    priceRange.gte != null &&
    priceRange.lte != null &&
    priceRange.gte > priceRange.lte
  )
    throw new CartError(400, "Intervalo de valor inválido");
  if (Object.keys(priceRange).length) where.total = priceRange;
  for (const [key, field] of [
    ["company", "companyName"],
    ["customer", "customerName"],
  ] as const) {
    const term = (params.get(key) ?? "").trim();
    if (term.length > 200) throw new CartError(400, "Filtro muito longo");
    if (term) where[field] = { contains: term };
  }
  const sku = (params.get("sku") ?? "").trim().toLocaleLowerCase("pt-BR");
  if (sku.length > 200) throw new CartError(400, "SKU muito longo");
  if (sku)
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      { skuSearchText: { contains: sku } },
    ];
  const [rows, total, activeCount, inactiveCount, potential] =
    await Promise.all([
      db.persistentCart.findMany({
        where,
        orderBy: [
          { companyName: "asc" },
          { companyId: "asc" },
          { updatedAt: "desc" },
          { id: "asc" },
        ],
        skip: (page - 1) * 25,
        take: 25,
        select: {
          id: true,
          version: true,
          generation: true,
          customerId: true,
          customerName: true,
          companyName: true,
          companyId: true,
          companyLocationId: true,
          companyLocationName: true,
          companyLinkStatus: true,
          models: true,
          pieces: true,
          brazilTotal: true,
          chinaTotal: true,
          total: true,
          currency: true,
          updatedAt: true,
          expiresAt: true,
          status: true,
        },
      }),
      db.persistentCart.count({ where }),
      db.persistentCart.count({ where: active }),
      db.persistentCart.count({ where: inactive }),
      db.persistentCart.aggregate({
        where: { shop, status: "ACTIVE", expiresAt: { gt: now } },
        _sum: { total: true },
      }),
    ]);
  const drafts = await cartDraftSummaries(db, shop, rows);
  return {
    retentionDays: RETENTION_DAYS,
    rows: rows.map((row) => ({
      ...row,
      displayStatus: drafts.get(row.id)?.draft
        ? "DRAFT_GENERATED"
        : displayStatus(row, now),
      draft: drafts.get(row.id)?.draft ?? null,
      draftPending: drafts.get(row.id)?.pending ?? false,
      draftPendingVersion: drafts.get(row.id)?.pendingVersion ?? null,
    })),
    page,
    pages: Math.max(1, Math.ceil(total / 25)),
    total,
    metrics: {
      active: activeCount,
      inactive: inactiveCount,
      potential: potential._sum.total ?? 0,
    },
  };
}
