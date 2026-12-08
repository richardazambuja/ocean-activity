import process from "node:process";
import prisma from "../app/db.server";
import { unauthenticated } from "../app/shopify.server";
import { repairCartCompanies } from "../app/cart/company-repair.server";

const shop = process.env.OCEAN_TARGET_SHOP;
if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop))
  throw new Error("Loja de destino inválida");
if (
  (process.argv.includes("--apply") && process.argv.includes("--dry-run")) ||
  process.argv.slice(2).some((arg) => !["--apply", "--dry-run"].includes(arg))
)
  throw new Error("Use --dry-run (padrão) ou --apply");
try {
  const { admin } = await unauthenticated.admin(shop);
  const apply = process.argv.includes("--apply");
  console.log(
    JSON.stringify({
      apply,
      ...(await repairCartCompanies(prisma, admin, shop, apply)),
    }),
  );
} finally {
  await prisma.$disconnect();
}
