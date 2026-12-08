import type { PrismaClient, Prisma } from "@prisma/client";
import { CartError } from "./domain";

type DB = Prisma.TransactionClient | PrismaClient;
export const STORAGE_ALERT = 300_000_000;
export const STORAGE_STOP = 350_000_000;
// Reserve covers shared PostgreSQL files, filesystem metadata and one WAL segment.
export const STORAGE_RESERVE = 64 * 1024 * 1024;
export type StorageProbe = (db: DB) => Promise<number>;
export const storageUsage: StorageProbe = async (db) => {
  const rows = await db.$queryRawUnsafe<Array<{ bytes: bigint }>>(`
    SELECT (coalesce((SELECT sum(pg_database_size(oid)) FROM pg_database),0)
      + coalesce((SELECT sum(size) FROM pg_ls_waldir()),0))::bigint AS bytes`);
  const bytes = Number(rows[0]?.bytes) + STORAGE_RESERVE;
  if (!Number.isSafeInteger(bytes) || bytes <= 0)
    throw new CartError(503, "Medição de armazenamento indisponível");
  return bytes;
};
export async function cartSavingEnabled(db: DB, shop: string) {
  const control = await db.cartControl.findUnique({ where: { shop } });
  return control?.enabled === true && !control.storageBlocked;
}
export async function lockCartControl(db: DB, shop: string) {
  if (process.env.DATABASE_URL?.startsWith("postgres"))
    await db.$queryRawUnsafe(
      'SELECT "shop" FROM "CartControl" WHERE "shop" = $1 FOR UPDATE',
      shop,
    );
}
export async function checkCartStorage(
  db: DB,
  shop: string,
  prospective = 0,
  probe = storageUsage,
) {
  const bytes = await probe(db);
  const control = await db.cartControl.findUnique({ where: { shop } });
  const blocked = bytes + prospective >= STORAGE_STOP;
  const alert = bytes + prospective >= STORAGE_ALERT;
  if (
    !control ||
    blocked ||
    control.storageAlert !== alert ||
    !control.storageCheckedAt ||
    +control.storageCheckedAt < Date.now() - 60000
  ) {
    await db.cartControl.upsert({
      where: { shop },
      create: {
        shop,
        enabled: false,
        storageBytes: BigInt(bytes),
        storageCheckedAt: new Date(),
        storageAlert: alert,
        storageBlocked: blocked,
      },
      update: {
        storageBytes: BigInt(bytes),
        storageCheckedAt: new Date(),
        storageAlert: alert,
        ...(blocked ? { enabled: false, storageBlocked: true } : {}),
      },
    });
    if (alert && !control?.storageAlert)
      console.warn(
        "[Ocean Cart] Alerta preventivo: armazenamento atingiu 300 MB",
      );
    if (blocked && !control?.storageBlocked)
      console.error(
        "[Ocean Cart] Novos salvamentos interrompidos no limite preventivo de 350 MB",
      );
  }
  return { bytes, blocked };
}
export class CartControls {
  constructor(
    private db: PrismaClient,
    private probe: StorageProbe = storageUsage,
  ) {}
  enabled(shop: string) {
    return cartSavingEnabled(this.db, shop);
  }
  async inspect(shop: string) {
    return this.db.$transaction(async (tx) => {
      await lockCartControl(tx, shop);
      return checkCartStorage(tx, shop, 0, this.probe);
    });
  }
  async setEnabled(shop: string, enabled: boolean) {
    const result = await this.db.$transaction(async (tx) => {
      await tx.cartControl.upsert({
        where: { shop },
        create: { shop, enabled: false },
        update: {},
      });
      await lockCartControl(tx, shop);
      if (enabled && (await checkCartStorage(tx, shop, 0, this.probe)).blocked)
        return false;
      await tx.cartControl.update({
        where: { shop },
        data: { enabled, ...(enabled ? { storageBlocked: false } : {}) },
      });
      return true;
    });
    if (!result)
      throw new CartError(
        409,
        "Armazenamento no limite preventivo de 350 MB; salvamento continua interrompido",
      );
  }
}
