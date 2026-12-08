import process from "node:process";
import prisma from "../app/db.server";
import { repairCartOrigins } from "../app/cart/origin-repair.server";
const shop = process.env.OCEAN_TARGET_SHOP;
if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop))
  throw new Error("Loja de destino inválida");
const args = process.argv.slice(2);
if (
  args.some((arg) => !["--apply", "--dry-run"].includes(arg)) ||
  (args.includes("--apply") && args.includes("--dry-run"))
)
  throw new Error("Use --dry-run (padrão) ou --apply");
try {
  const apply = args.includes("--apply");
  console.log(
    JSON.stringify({
      apply,
      ...(await repairCartOrigins(prisma, shop, apply)),
    }),
  );
} finally {
  await prisma.$disconnect();
}
