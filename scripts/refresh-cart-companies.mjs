import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
await mkdir("node_modules/.cache", { recursive: true });
await build({
  entryPoints: ["scripts/refresh-cart-companies.ts"],
  outfile: "node_modules/.cache/refresh-cart-companies.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
});
await import("../node_modules/.cache/refresh-cart-companies.mjs");
