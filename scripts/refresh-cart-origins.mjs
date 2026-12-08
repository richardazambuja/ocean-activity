import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
await mkdir("node_modules/.cache", { recursive: true });
await build({
  entryPoints: ["scripts/refresh-cart-origins.ts"],
  outfile: "node_modules/.cache/refresh-cart-origins.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
});
await import("../node_modules/.cache/refresh-cart-origins.mjs");
