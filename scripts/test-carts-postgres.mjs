import process from "node:process";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// This runner creates its own isolated local database. It never uses DATABASE_URL.
const bin = process.env.CART_TEST_PG_BIN || "/usr/lib/postgresql/18/bin";
const dir = await mkdtemp(join(tmpdir(), "ocean-cart-pg-"));
const cache = resolve("node_modules/.cache/ocean-cart-pg-tests");
await mkdir(cache, { recursive: true });
const url = `postgresql://cart_test@localhost:55439/postgres?host=${encodeURIComponent(dir)}`;
const env = { ...process.env, DATABASE_URL: url };
const run = (file, args, options = {}) =>
  execFileSync(file, args, {
    env,
    stdio: "inherit",
    ...options,
  });
const prisma = (args, options) =>
  run(
    process.execPath,
    ["node_modules/prisma/build/index.js", ...args],
    options,
  );
let started = false;
try {
  run(
    join(bin, "initdb"),
    [
      "-D",
      join(dir, "data"),
      "-A",
      "trust",
      "-U",
      "cart_test",
      "--no-locale",
      "-E",
      "UTF8",
    ],
    { stdio: "pipe" },
  );
  run(join(bin, "pg_ctl"), [
    "-D",
    join(dir, "data"),
    "-l",
    join(dir, "server.log"),
    "-o",
    `-k ${dir} -c listen_addresses='' -p 55439 -F`,
    "-w",
    "start",
  ]);
  started = true;
  const source = await readFile("prisma/production/schema.prisma", "utf8");
  const schema = source.replace(
    'provider = "prisma-client-js"',
    `provider = "prisma-client-js"\n  output = ${JSON.stringify(join(cache, "client"))}`,
  );
  const fullSchema = join(cache, "schema.prisma");
  await writeFile(fullSchema, schema);
  await cp("prisma/production/migrations", join(cache, "migrations"), {
    recursive: true,
  });
  run(join(bin, "createdb"), [
    "-h",
    dir,
    "-p",
    "55439",
    "-U",
    "cart_test",
    "migration_deploy",
  ]);
  const deploymentEnv = {
    ...env,
    DATABASE_URL: url.replace("/postgres?", "/migration_deploy?"),
  };
  prisma(["migrate", "deploy", "--schema", fullSchema], { env: deploymentEnv });
  prisma(["migrate", "deploy", "--schema", fullSchema], { env: deploymentEnv });
  prisma(["migrate", "status", "--schema", fullSchema], { env: deploymentEnv });
  prisma(
    [
      "migrate",
      "diff",
      "--from-url",
      deploymentEnv.DATABASE_URL,
      "--to-schema-datamodel",
      fullSchema,
      "--exit-code",
    ],
    { env: deploymentEnv },
  );
  prisma(["generate", "--schema", fullSchema]);
  run(process.execPath, ["scripts/test-carts.mjs"], {
    env: {
      ...env,
      CART_TEST_DATABASE_URL: url,
      CART_TEST_CLIENT: join(cache, "client/index.js"),
    },
  });
  if (process.env.CART_STORAGE_ESTIMATE === "true")
    run(process.execPath, ["scripts/estimate-cart-storage.mjs"], {
      env: { ...env, CART_TEST_CLIENT: join(cache, "client/index.js") },
    });
} finally {
  if (started)
    run(join(bin, "pg_ctl"), [
      "-D",
      join(dir, "data"),
      "-m",
      "fast",
      "-w",
      "stop",
    ]);
}
