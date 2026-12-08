import process from "node:process";
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

// Prepare a reviewable copy; never change the existing deployment directory.
const source = resolve(".");
const base = resolve(process.argv[2] || "../ocean-activity-railway-joias");
const destination = await mkdtemp(join(tmpdir(), "ocean-cart-homologacao-"));
const excluded = new Set([
  "node_modules",
  ".git",
  ".shopify",
  ".railway",
  ".aws",
  ".codex",
  ".agents",
  "backups",
  "build",
  ".react-router",
  ".cache",
  "PASSOS-RAILWAY.txt",
  "railway.json.legacy",
]);
await cp(base, destination, {
  recursive: true,
  filter(path) {
    const name = basename(path);
    return (
      !excluded.has(name) &&
      !name.startsWith(".env") &&
      !name.endsWith(".py") &&
      !/\.(zip|sqlite|db|bak|log)(-|$)/.test(name)
    );
  },
});
const changed = [];
async function copy(relative, target = relative) {
  await mkdir(dirname(join(destination, target)), { recursive: true });
  await cp(join(source, relative), join(destination, target), {
    recursive: true,
  });
  changed.push(target);
}
await copy("app/cart");
for (const name of [
  "app.carrinhos.tsx",
  "app.carrinhos_.rascunho.ts",
  "app.privacidade-carrinhos.ts",
  "webhooks.cart.privacy.tsx",
])
  await copy("app/routes/" + name);
await copy(
  "extensions/ocean-activity-identity/assets/ocean-persistent-cart.js",
);
await copy(
  "extensions/ocean-activity-identity/blocks/ocean-persistent-cart.liquid",
);
for (const relative of [
  "tests",
  "scripts/test-carts.mjs",
  "scripts/test-carts-postgres.mjs",
  "scripts/estimate-cart-storage.mjs",
  "scripts/cart-maintenance.mjs",
  "scripts/refresh-cart-companies.mjs",
  "scripts/refresh-cart-companies.ts",
  "docs/cart-persistence",
])
  await copy(relative);

// Production uses a non-nested customer route; exercise that existing loader in the regression suite.
try {
  await access(join(destination, "app/routes/app.clientes_.$customerId.tsx"));
  const regressionPath = join(destination, "tests/regression-entry.ts");
  await writeFile(
    regressionPath,
    (await readFile(regressionPath, "utf8")).replace(
      "../app/routes/app.clientes.$customerId",
      "../app/routes/app.clientes_.$customerId",
    ),
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

async function patch(relative, before, after) {
  const path = join(destination, relative);
  const text = await readFile(path, "utf8");
  if (
    !text.includes(before) ||
    text.indexOf(before) !== text.lastIndexOf(before)
  )
    throw new Error(
      `Revisão necessária: ponto de integração mudou em ${relative}`,
    );
  await writeFile(path, text.replace(before, after));
  changed.push(relative);
}
await patch(
  "app/routes/proxy.activity.ts",
  'import prisma from "../db.server";',
  'import prisma from "../db.server";\nimport { cartProxy } from "../cart/proxy.server";',
);
await patch(
  "app/routes/proxy.activity.ts",
  "export async function action({ request }: ActionFunctionArgs) {",
  'export async function action({ request }: ActionFunctionArgs) {\n  if (new URL(request.url).searchParams.get("resource") === "cart") return cartProxy(request);',
);
await patch(
  "app/routes/app.tsx",
  '<s-link href="/app">Home</s-link>',
  '<s-link href="/app">Home</s-link>\n        <s-link href="/app/carrinhos">CARRINHOS</s-link>',
);
await patch(
  "app/routes/app._index.tsx",
  "Clientes monitorados →\n        </Link>",
  'Clientes monitorados →\n        </Link>\n        <Link to="/app/carrinhos" style={{ marginLeft: 16, color: "#2463a6", fontSize: 14, fontWeight: 700 }}>CARRINHOS →</Link>',
);

const cartModels = (
  await readFile(join(source, "prisma/production/schema.prisma"), "utf8")
).split("model PersistentCart {")[1];
if (!cartModels) throw new Error("Modelos de carrinho não encontrados");
const schemaPath = join(destination, "prisma/schema.prisma");
const existingSchema = await readFile(schemaPath, "utf8");
if (
  !/provider\s*=\s*"postgresql"/.test(existingSchema) ||
  existingSchema.includes("model PersistentCart")
)
  throw new Error(
    "A base precisa ser PostgreSQL com a baseline existente, ainda sem carrinhos",
  );
await writeFile(
  schemaPath,
  existingSchema + "\nmodel PersistentCart {" + cartModels,
);
changed.push("prisma/schema.prisma");
await copy("prisma/production", "prisma/production");
await copy(
  "prisma/production/migrations/20261202120000_persistent_carts",
  "prisma/migrations/20261202120000_persistent_carts",
);
await copy(
  "prisma/production/migrations/20261203180000_cart_control",
  "prisma/migrations/20261203180000_cart_control",
);

await copy(
  "prisma/production/migrations/20261203190000_company_cart_context",
  "prisma/migrations/20261203190000_company_cart_context",
);
await copy(
  "prisma/production/migrations/20261204120000_cart_retention_seven_days",
  "prisma/migrations/20261204120000_cart_retention_seven_days",
);
await copy(
  "prisma/production/migrations/20261204150000_cart_draft_attempts",
  "prisma/migrations/20261204150000_cart_draft_attempts",
);
const packagePath = join(destination, "package.json");
const pkg = JSON.parse(await readFile(packagePath, "utf8"));
const localPkg = JSON.parse(
  await readFile(join(source, "package.json"), "utf8"),
);
for (const script of [
  "test",
  "test:postgres",
  "cart:purge",
  "cart:refresh-companies",
])
  pkg.scripts[script] = localPkg.scripts[script];
pkg.scripts.test = localPkg.scripts["test:postgres"];
await writeFile(packagePath, JSON.stringify(pkg, null, 2) + "\n");
changed.push("package.json");

const checksum = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
async function verifyTree(relative) {
  for (const entry of await readdir(join(base, relative), {
    withFileTypes: true,
  })) {
    if (excluded.has(entry.name)) continue;
    const path = join(relative, entry.name);
    if (entry.isDirectory()) await verifyTree(path);
    else if (
      (await checksum(join(base, path))) !==
      (await checksum(join(destination, path)))
    )
      throw new Error(`Arquivo preservado divergiu: ${path}`);
  }
}
await verifyTree("extensions/ocean-activity-pixel");
for (const path of [
  "server.mjs",
  "Dockerfile",
  "package-lock.json",
  "app/routes/api.activity.ts",
  "app/shopify.server.ts",
  "shopify.app.toml",
  "prisma/migrations/00000000000000_ocean_joias_init/migration.sql",
  "extensions/ocean-activity-identity/assets/ocean-identity-check.js",
  "extensions/ocean-activity-identity/blocks/ocean-identity-check.liquid",
])
  if (
    (await checksum(join(base, path))) !==
    (await checksum(join(destination, path)))
  )
    throw new Error(`Arquivo preservado divergiu: ${path}`);
await writeFile(
  join(destination, "HOMOLOGACAO.json"),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      base,
      destination,
      changed: [...new Set(changed)],
      pixelPreserved: true,
      runtimePreserved: true,
      deployPerformed: false,
      flags: {
        OCEAN_CART_ENABLED: false,
        OCEAN_CART_AUDIENCE: "pilot",
        OCEAN_CART_CUSTOMER_ALLOWLIST: "",
        OCEAN_CART_RESTORE_ENABLED: false,
        OCEAN_CART_ORDER_WEBHOOK_READY: false,
      },
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    destination,
    deployPerformed: false,
    pixelPreserved: true,
    runtimePreserved: true,
  }),
);
