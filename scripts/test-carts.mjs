import process from "node:process";
import { build } from "esbuild";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
await mkdir("node_modules/.cache/ocean-cart-tests", { recursive: true });
const output = process.env.CART_TEST_CLIENT
  ? "cart.postgres.test.mjs"
  : "cart.test.mjs";
await build({
  entryPoints: ["tests/cart.test.ts"],
  outfile: "node_modules/.cache/ocean-cart-tests/" + output,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  jsx: "automatic",
  plugins: [
    {
      name: "regression-test-boundaries",
      setup(build) {
        if (process.env.CART_TEST_CLIENT)
          build.onResolve({ filter: /^@prisma\/client$/ }, () => ({
            path: process.env.CART_TEST_CLIENT,
            external: true,
          }));
        build.onResolve({ filter: /\/shopify\.server$/ }, () => ({
          path: resolve("tests/fixtures/shopify.ts"),
        }));
        build.onResolve({ filter: /\/db\.server$/ }, () => ({
          path: resolve("tests/fixtures/db.ts"),
        }));
      },
    },
  ],
});
await import("../node_modules/.cache/ocean-cart-tests/" + output);
