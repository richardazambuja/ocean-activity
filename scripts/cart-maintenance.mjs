import process from "node:process";
import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
await mkdir("node_modules/.cache", { recursive: true });
await build({
  entryPoints: ["app/cart/store.server.ts"],
  outfile: "node_modules/.cache/cart-store.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
});
const { PrismaClient } = await import("@prisma/client");
const { CartStore } = await import("../node_modules/.cache/cart-store.mjs");
const db = new PrismaClient();
try {
  if (process.argv[2] !== "purge") throw new Error("Usage: npm run cart:purge");
  await new CartStore(db).purge();
  console.log("Expired cart data purged.");
} finally {
  await db.$disconnect();
}
