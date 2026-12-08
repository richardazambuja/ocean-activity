import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
await mkdir("node_modules/.cache", { recursive: true });
await build({
  entryPoints: ["scripts/preview-carts.tsx"],
  outfile: "node_modules/.cache/cart-preview.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  jsx: "automatic",
});
await import("../node_modules/.cache/cart-preview.mjs");
