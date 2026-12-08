/* eslint-disable @typescript-eslint/no-explicit-any */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "@shopify/shopify-app-react-router/adapters/node";
import {
  shopifyApp,
  ApiVersion,
  AppDistribution,
} from "@shopify/shopify-app-react-router/server";
import { Session } from "@shopify/shopify-api";
import { randomUUID, createHmac } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { CartDraftService } from "../app/cart/draft-service.server";
import {
  requireDraftActor,
  assertOnlineDraftAccess,
} from "../app/cart/draft-auth.server";
import { createDraftAction } from "../app/cart/draft-handler.server";
import type {
  DraftAdmin,
  NativeDraft,
} from "../app/cart/draft-commerce.server";
import type { DraftActionResult } from "../app/cart/draft-types";
import { CartStore, publicCart } from "../app/cart/store.server";
import {
  hash,
  contentHash,
  normalizeLines,
  RETENTION_MS,
  verifyProxyIdentity,
  originForSku,
  totals,
} from "../app/cart/domain";
import { requireB2BContext } from "../app/cart/shopify-data.server";
import {
  CartControls,
  STORAGE_ALERT,
  STORAGE_STOP,
  storageUsage,
} from "../app/cart/control.server";
import { repairCartCompanies } from "../app/cart/company-repair.server";
import { cartCustomerAllowed } from "../app/cart/rollout.server";
import { createCartProxy } from "../app/cart/handler.server";
import { filterLinesByOrigin, originAppearance } from "../app/cart/origin";
import { repairCartOrigins } from "../app/cart/origin-repair.server";
import { CartItemsTable } from "../app/cart/CartItemsTable";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { cartReport } from "../app/cart/report.server";
import {
  createCartController,
  cartDigest,
} from "../extensions/ocean-activity-identity/assets/ocean-persistent-cart.js";
import {
  ingestActivity,
  activityDashboard,
  customerList,
  customerDetail,
  customerProducts,
  activityHistory,
  draftList,
  settingsPage,
} from "./regression-entry";
let db: PrismaClient, store: CartStore;
let pixelMigrationPreserved = false;
let existingRetentionMigrationPassed = false;
const captureQueries = false;
const capturedQueries: string[] = [];
const shop = "ocean-activity-dev.myshopify.com";
const customer = () => String(Math.floor(Math.random() * 1e12));
const line = (variantId = "101", quantity = 2) => ({
  variantId,
  quantity,
  properties: {},
  sellingPlan: null,
  title: "Brinco Ocean",
  variant: "Dourado",
  sku: variantId === "102" ? "INST102" : "BR101",
  price: 2500,
  image: "https://cdn.shopify.com/test.png",
  origin: variantId === "102" ? "CHINA" : "BRAZIL",
});
const owner = (id: string, companyId = "10", companyLocationId = "20") => ({
  shop,
  customerId: id,
  companyId,
  companyLocationId,
});
async function save(
  id: string,
  baseVersion = 0,
  lines = [line()],
  options: Record<string, unknown> = {},
) {
  return store.write({
    ...owner(id),
    customerName: "Cliente " + id,
    companyName: "Empresa Ocean",
    companyLocationName: "Matriz",
    baseVersion,
    mutationId: randomUUID(),
    lines,
    currency: "BRL",
    ...options,
  });
}
const profile = (locations = ["20"], companyId = "10") => ({
  displayName: "Comprador",
  companyContactProfiles: [
    {
      company: {
        id: "gid://shopify/Company/" + companyId,
        name: "Empresa Ocean",
      },
      roleAssignments: {
        nodes: locations.map((id) => ({
          companyLocation: {
            id: "gid://shopify/CompanyLocation/" + id,
            name: "Local " + id,
          },
        })),
        pageInfo: { hasNextPage: false },
      },
    },
  ],
});
const adminProfile = (data: any) => ({
  graphql: async () => Response.json({ data: { customer: data } }),
});
before(async () => {
  const dir = await mkdtemp(join(tmpdir(), "ocean-cart-test-"));
  const client = new PrismaClient({
    datasourceUrl:
      process.env.CART_TEST_DATABASE_URL || "file:" + join(dir, "test.sqlite"),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (event) => {
    if (captureQueries) capturedQueries.push(event.query);
  });
  db = client;
  const migrationRoot = process.env.CART_TEST_DATABASE_URL
    ? "prisma/production/migrations"
    : "prisma/migrations";
  const migrations = (await readdir(migrationRoot, { withFileTypes: true }))
    .filter((x) => x.isDirectory())
    .map((x) => x.name)
    .sort();
  for (const migration of migrations) {
    const carts =
      migration.endsWith("persistent_carts") ||
      migration.endsWith("cart_control") ||
      migration.endsWith("company_cart_context") ||
      migration.endsWith("cart_retention_seven_days") ||
      migration.endsWith("cart_draft_attempts");
    const pixelSchema = async () =>
      process.env.CART_TEST_DATABASE_URL
        ? db.$queryRawUnsafe(
            `SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('Session', 'ActivityEvent', 'CustomerIdentityGrant') ORDER BY table_name, ordinal_position`,
          )
        : db.$queryRawUnsafe(
            `SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('Session', 'ActivityEvent', 'CustomerIdentityGrant') ORDER BY name`,
          );
    const beforeSchema = carts ? await pixelSchema() : null;
    if (carts) {
      await db.session.create({
        data: {
          id: "migration-session",
          shop,
          state: "fixture",
          accessToken: "fixture-only",
        },
      });
      await db.activityEvent.create({
        data: {
          eventId: "migration-event",
          shop,
          eventName: "page_viewed",
          occurredAt: new Date(),
        },
      });
      await db.customerIdentityGrant.create({
        data: {
          id: "migration-grant",
          shop,
          customerId: "100",
          tokenHash: "fixture-only",
          expiresAt: new Date(Date.now() + 60000),
        },
      });
    }
    if (migration.endsWith("cart_retention_seven_days")) {
      for (const age of [2, 8]) {
        const updatedAt = new Date(Date.now() - age * 86400000);
        await db.persistentCart.create({
          data: {
            id: "retention-migration-" + age,
            ...owner("990000" + age),
            customerName: "Fixture",
            companyName: "Empresa Fixture",
            companyLocationName: "Matriz",
            companyLinkStatus: "VERIFIED",
            generation: randomUUID(),
            contentHash: contentHash([line()]),
            itemsJson: JSON.stringify([line()]),
            version: 4,
            updatedAt,
            expiresAt: new Date(+updatedAt + 90 * 86400000),
          },
        });
      }
      await db.cartMutation.create({
        data: {
          id: "retention-receipt",
          shop,
          customerId: "9900002",
          mutationId: randomUUID(),
          requestHash: "fixture",
          version: 4,
          expiresAt: new Date(Date.now() + 88 * 86400000),
        },
      });
    }
    const sql = await readFile(
      migrationRoot + "/" + migration + "/migration.sql",
      "utf8",
    );
    for (const statement of sql.split(";").filter((s) => s.trim()))
      await db.$executeRawUnsafe(statement);
    if (migration.endsWith("cart_retention_seven_days")) {
      for (const age of [2, 8]) {
        const cart = await db.persistentCart.findUniqueOrThrow({
          where: { id: "retention-migration-" + age },
        });
        assert.equal(+cart.expiresAt - +cart.updatedAt, 7 * 86400000);
        assert.equal(cart.companyId, "10");
        assert.equal(cart.companyLocationId, "20");
        assert.equal(cart.version, 4);
        assert.equal(cart.itemsJson, JSON.stringify([line()]));
        assert.equal(cart.expiresAt > new Date(), age === 2);
      }
      const receipt = await db.cartMutation.findUniqueOrThrow({
        where: { id: "retention-receipt" },
      });
      assert.ok(
        Math.abs(+receipt.expiresAt - Date.now() - 5 * 86400000) < 10000,
      );
      await db.persistentCart.deleteMany({
        where: { id: { startsWith: "retention-migration-" } },
      });
      await db.cartMutation.delete({ where: { id: "retention-receipt" } });
      existingRetentionMigrationPassed = true;
    }
    if (carts) {
      assert.deepEqual(await pixelSchema(), beforeSchema);
      assert.equal(
        (
          await db.session.findUniqueOrThrow({
            where: { id: "migration-session" },
          })
        ).accessToken,
        "fixture-only",
      );
      assert.equal(
        (
          await db.activityEvent.findUniqueOrThrow({
            where: { eventId: "migration-event" },
          })
        ).eventName,
        "page_viewed",
      );
      assert.equal(
        (
          await db.customerIdentityGrant.findUniqueOrThrow({
            where: { id: "migration-grant" },
          })
        ).tokenHash,
        "fixture-only",
      );
      await db.session.delete({ where: { id: "migration-session" } });
      await db.activityEvent.delete({ where: { eventId: "migration-event" } });
      await db.customerIdentityGrant.delete({
        where: { id: "migration-grant" },
      });
      pixelMigrationPreserved = true;
    }
  }
  globalThis.oceanRegressionDb = db;
  store = new CartStore(db, async () => 100_000_000);
  await new CartControls(db, async () => 100_000_000).setEnabled(shop, true);
});
after(async () => {
  await db.$disconnect();
});
test("migrations preservam esquema e dados do Pixel", () =>
  assert.ok(pixelMigrationPreserved));
test("empresa, local e comprador persistidos com totais Brasil/China", async () => {
  const id = customer();
  await save(id, 0, [line(), line("102", 3)]);
  const c = await store.read(owner(id));
  assert.equal(c?.companyId, "10");
  assert.equal(c?.companyLocationId, "20");
  assert.equal(c?.customerId, id);
  assert.equal(c?.brazilTotal, 5000);
  assert.equal(c?.chinaTotal, 7500);
  assert.equal(c?.total, 12500);
  assert.equal(c?.companyLinkStatus, "VERIFIED");
  assert.equal(+c!.expiresAt - +c!.updatedAt, RETENTION_MS);
});
test("compradores da mesma empresa não sobrescrevem produtos", async () => {
  const a = customer(),
    b = customer();
  await save(a);
  await save(b, 0, [line("102", 4)]);
  await save(a, 1, [line("101", 7)]);
  assert.equal((await store.read(owner(b)))?.pieces, 4);
  assert.equal((await store.read(owner(a)))?.pieces, 7);
});
test("mesmo comprador em empresas/locais diferentes fica isolado", async () => {
  const id = customer();
  await save(id);
  await save(id, 0, [line("102", 8)], { companyLocationId: "21" });
  await save(id, 0, [line("102", 9)], { companyId: "11" });
  assert.equal((await store.read(owner(id)))?.pieces, 2);
  assert.equal((await store.read(owner(id, "10", "21")))?.pieces, 8);
  assert.equal((await store.read(owner(id, "11", "20")))?.pieces, 9);
  assert.equal(
    await store.read({ ...owner(id), shop: "foreign.myshopify.com" }),
    null,
  );
});
test("atualizar e remover itens não cria registros duplicados", async () => {
  const id = customer();
  await save(id);
  await save(id, 1, [line("101", 4)]);
  await save(id, 2, []);
  const c = await store.read(owner(id));
  assert.equal(c?.status, "EMPTY");
  assert.equal(c?.total, 0);
  assert.equal(await db.persistentCart.count({ where: { customerId: id } }), 1);
});
test("requisições repetidas não geram gravações nem renovam retenção", async () => {
  const id = customer(),
    mutationId = randomUUID();
  await save(id, 0, [line()], { mutationId });
  const a = await store.read(owner(id));
  assert.equal(
    ((await save(id, 0, [line()], { mutationId })) as any).replayed,
    true,
  );
  assert.equal(((await save(id, 1)) as any).unchanged, true);
  const b = await store.read(owner(id));
  assert.equal(+a!.expiresAt, +b!.expiresAt);
  assert.equal(+a!.updatedAt, +b!.updatedAt);
  assert.equal(await db.cartMutation.count({ where: { customerId: id } }), 1);
  assert.equal(await db.cartBinding.count({ where: { customerId: id } }), 0);
});
test("CAS e mutação não podem atravessar contexto B2B", async () => {
  const id = customer(),
    mutationId = randomUUID();
  await save(id, 0, [line()], { mutationId });
  await assert.rejects(save(id, 0, [line("102")]), { status: 409 });
  await assert.rejects(save(id, 0, [line()], { mutationId, companyId: "11" }), {
    status: 409,
  });
});
test("Shopify autoriza somente o vínculo empresarial e local do comprador", async () => {
  assert.equal(
    (await requireB2BContext(adminProfile(profile()), "1", "10", "20"))
      .companyLocationName,
    "Local 20",
  );
  await assert.rejects(
    requireB2BContext(adminProfile(profile()), "1", "11", "20"),
    { status: 403 },
  );
  await assert.rejects(
    requireB2BContext(adminProfile(profile()), "1", "10", "21"),
    { status: 403 },
  );
  await assert.rejects(
    requireB2BContext(
      adminProfile({ companyContactProfiles: [] }),
      "1",
      "10",
      "20",
    ),
    { status: 403 },
  );
});
test("retorno público não permite recuperar produtos salvos", async () => {
  const id = customer();
  await save(id);
  assert.equal("items" in publicCart(await store.read(owner(id))), false);
});
test("identidade assinada rejeita cliente ausente, duplicado e loja diferente", () => {
  const url = new URL(
    `https://test/?shop=${shop}&logged_in_customer_id=1&timestamp=${Math.floor(Date.now() / 1000)}`,
  );
  assert.equal(verifyProxyIdentity(url, shop, shop).customerId, "1");
  url.searchParams.append("logged_in_customer_id", "2");
  assert.throws(() => verifyProxyIdentity(url, shop, shop), { status: 401 });
  assert.throws(
    () => verifyProxyIdentity(new URL("https://test/"), shop, shop),
    { status: 401 },
  );
});
test("audiência B2B não exige autorizador externo ou atividade de catálogo", () => {
  process.env.OCEAN_CART_AUDIENCE = "b2b";
  assert.equal(cartCustomerAllowed("100"), true);
  assert.equal(cartCustomerAllowed(""), false);
});
test("variáveis legadas de piloto não restringem clientes B2B novos", () => {
  const audience = process.env.OCEAN_CART_AUDIENCE;
  const allowlist = process.env.OCEAN_CART_CUSTOMER_ALLOWLIST;
  try {
    process.env.OCEAN_CART_AUDIENCE = "pilot";
    process.env.OCEAN_CART_CUSTOMER_ALLOWLIST = "1";
    assert.equal(cartCustomerAllowed("2"), true);
    delete process.env.OCEAN_CART_AUDIENCE;
    delete process.env.OCEAN_CART_CUSTOMER_ALLOWLIST;
    assert.equal(cartCustomerAllowed("3"), true);
    assert.equal(cartCustomerAllowed("1@example.com"), false);
  } finally {
    if (audience == null) delete process.env.OCEAN_CART_AUDIENCE;
    else process.env.OCEAN_CART_AUDIENCE = audience;
    if (allowlist == null) delete process.env.OCEAN_CART_CUSTOMER_ALLOWLIST;
    else process.env.OCEAN_CART_CUSTOMER_ALLOWLIST = allowlist;
  }
});
test("backfill único é seguro e preserva produtos, versão e retenção", async () => {
  const id = customer();
  await save(id);
  const old = await store.read(owner(id));
  await db.persistentCart.update({
    where: { id: old!.id },
    data: {
      companyId: "",
      companyLocationId: "",
      companyLinkStatus: "UNRESOLVED",
    },
  });
  const result = await repairCartCompanies(
    db,
    adminProfile(profile()),
    shop,
    true,
  );
  assert.ok(result.updated >= 1);
  const next = await store.read(owner(id));
  assert.equal(next!.itemsJson, old!.itemsJson);
  assert.equal(next!.version, old!.version);
  assert.equal(+next!.updatedAt, +old!.updatedAt);
  assert.equal(+next!.expiresAt, +old!.expiresAt);
});
test("backfill ambíguo não inventa local nem mistura carrinhos", async () => {
  const id = customer();
  const base = await store.read(
    owner(
      (await db.persistentCart.findFirstOrThrow({ where: { companyId: "10" } }))
        .customerId,
    ),
  );
  const legacy = await db.persistentCart.create({
    data: {
      ...base!,
      id: randomUUID(),
      customerId: id,
      companyId: "",
      companyLocationId: "",
      companyLinkStatus: "UNRESOLVED",
    },
  });
  await repairCartCompanies(
    db,
    adminProfile(profile(["20", "21"])),
    shop,
    true,
  );
  assert.equal(
    (await db.persistentCart.findUniqueOrThrow({ where: { id: legacy.id } }))
      .companyId,
    "",
  );
});
test("backfill com colisão conserva os dois registros", async () => {
  const id = customer();
  await save(id);
  const base = (await store.read(owner(id)))!;
  const legacy = await db.persistentCart.create({
    data: {
      ...base,
      id: randomUUID(),
      companyId: "",
      companyLocationId: "",
      companyLinkStatus: "UNRESOLVED",
    },
  });
  const result = await repairCartCompanies(
    db,
    adminProfile(profile()),
    shop,
    true,
  );
  assert.ok(result.conflicts >= 1);
  assert.ok(await db.persistentCart.findUnique({ where: { id: legacy.id } }));
});
test("painel ordena por empresa e filtra empresa, comprador e SKU", async () => {
  const id = customer();
  await save(id, 0, [line("102")], {
    companyName: "Empresa Filtro",
    customerName: "Comprador Filtro",
  });
  const report = await cartReport(
    db,
    shop,
    new URLSearchParams({
      company: "Filtro",
      customer: "Comprador",
      sku: "INST102",
    }),
  );
  assert.equal(report.total, 1);
  assert.equal(report.rows[0].customerId, id);
  assert.equal(report.rows[0].companyId, "10");
  assert.equal(
    (await cartReport(db, "foreign.myshopify.com", new URLSearchParams()))
      .total,
    0,
  );
});
test("pausa impede novas gravações e mantém consulta administrativa", async () => {
  const id = customer();
  await save(id);
  const controls = new CartControls(db, async () => 100_000_000);
  await controls.setEnabled(shop, false);
  await assert.rejects(save(id, 1, [line("102")]), { status: 503 });
  assert.equal((await store.read(owner(id)))?.pieces, 2);
  await controls.setEnabled(shop, true);
});
test("300 MB gera alerta; 350 MB interrompe e mantém pausa persistida", async () => {
  let bytes = STORAGE_ALERT;
  const controls = new CartControls(db, async () => bytes);
  await controls.inspect(shop);
  assert.equal(
    (await db.cartControl.findUniqueOrThrow({ where: { shop } })).storageAlert,
    true,
  );
  bytes = STORAGE_STOP;
  await controls.inspect(shop);
  assert.equal(await controls.enabled(shop), false);
  await assert.rejects(controls.setEnabled(shop, true), { status: 409 });
  bytes = 100_000_000;
  await controls.setEnabled(shop, true);
  assert.equal(await controls.enabled(shop), true);
});
test("limite prospectivo bloqueia escrita e confirma flag fora da transação", async () => {
  const guarded = new CartStore(db, async () => STORAGE_STOP - 100);
  const id = customer();
  await assert.rejects(
    guarded.write({
      ...owner(id),
      companyName: "Empresa",
      companyLocationName: "Matriz",
      customerName: "Comprador",
      baseVersion: 0,
      mutationId: randomUUID(),
      currency: "BRL",
      lines: [line()],
    }),
    { status: 503 },
  );
  assert.equal(await store.read(owner(id)), null);
  assert.equal(
    (await db.cartControl.findUniqueOrThrow({ where: { shop } }))
      .storageBlocked,
    true,
  );
  await new CartControls(db, async () => 100_000_000).setEnabled(shop, true);
});
test("falha de medição bloqueia somente persistência sem gravar dados parciais", async () => {
  const guarded = new CartStore(db, async () => {
    throw new Error("probe unavailable");
  });
  const id = customer();
  await assert.rejects(
    guarded.write({
      ...owner(id),
      companyName: "Empresa",
      companyLocationName: "Matriz",
      customerName: "Comprador",
      baseVersion: 0,
      mutationId: randomUUID(),
      currency: "BRL",
      lines: [line()],
    }),
  );
  assert.equal(await store.read(owner(id)), null);
});
test("medidor PostgreSQL utiliza dados físicos e WAL com reserva", async () => {
  if (process.env.CART_TEST_DATABASE_URL)
    assert.ok((await storageUsage(db)) > 64 * 1024 * 1024);
});
test("digest do browser corresponde à normalização do backend", async () => {
  assert.equal(
    await cartDigest([line(), line("102")]),
    contentHash(normalizeLines([line(), line("102")])),
  );
});
function browserFixture(initial = [line()], observedMutation = true) {
  let items = initial,
    version = 0,
    saved = contentHash([]),
    writes = 0;
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
  };
  const fetcher = async (url: string, options: any = {}) => {
    if (url.endsWith("cart.js"))
      return Response.json({
        currency: "BRL",
        items: items.map((l) => ({ ...l, variant_id: l.variantId })),
      });
    assert.ok(url.includes("resource=cart"));
    const body = JSON.parse(options.body);
    assert.equal(body.companyId, "10");
    assert.equal(body.companyLocationId, "20");
    if (body.operation === "write") {
      writes++;
      version++;
      saved = contentHash(body.items);
    }
    return Response.json({
      customerId: "1",
      companyId: "10",
      companyLocationId: "20",
      version,
      contentHash: saved,
    });
  };
  const controller = createCartController({
    fetcher,
    storage,
    customerId: "1",
    companyId: "10",
    companyLocationId: "20",
  });
  if (observedMutation) controller.notifyMutation();
  return {
    controller,
    storage,
    setItems: (next: typeof items) => {
      items = next;
    },
    writes: () => writes,
  };
}
test("browser salva, atualiza e remove sem gravações duplicadas ou polling", async () => {
  const f = browserFixture();
  await f.controller.sync();
  assert.equal(f.writes(), 1);
  await f.controller.sync();
  assert.equal(f.writes(), 1);
  f.setItems([line("102", 4)]);
  f.controller.notifyMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 2);
  f.setItems([]);
  f.controller.notifyMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 3);
});
test("primeiro navegador vazio não cadastra carrinho", async () => {
  const f = browserFixture([], false);
  await f.controller.sync();
  assert.equal(f.writes(), 0);
});
test("novo dispositivo não sobrescreve snapshot existente sem movimentação", async () => {
  const f = browserFixture();
  await f.controller.sync();
  f.storage.setItem("ocean:cart-owner:v2", "null");
  f.setItems([line("102", 9)]);
  await f.controller.sync();
  assert.equal(f.writes(), 1);
});
test("browser vazio no retorno não apaga snapshot e logout interrompe salvamento", async () => {
  const f = browserFixture();
  await f.controller.sync();
  f.setItems([]);
  await f.controller.sync();
  assert.equal(f.writes(), 1);
  f.controller.stop();
  f.controller.notifyMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 1);
});
test("mudança de comprador/local exige confirmação antes de copiar itens", async () => {
  const f = browserFixture([line()], false);
  f.storage.setItem(
    "ocean:cart-owner:v2",
    JSON.stringify({ owner: "10:21:2" }),
  );
  await f.controller.sync();
  assert.equal(f.writes(), 0);
  await f.controller.sync("local");
  assert.equal(f.writes(), 1);
});
test("mutação em andamento aguarda conclusão e salva última quantidade", async () => {
  const f = browserFixture();
  f.controller.beginMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 0);
  f.setItems([line("101", 8)]);
  f.controller.endMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 1);
});
test("recuperação e alterações nativas de carrinho removidas da extensão", async () => {
  const js = await readFile(
    "extensions/ocean-activity-identity/assets/ocean-persistent-cart.js",
    "utf8",
  );
  assert.doesNotMatch(
    js,
    /operation:\s*["']recover|restoreEnabled|cart-restored|setInterval|__ocean_cart_binding/,
  );
  assert.doesNotMatch(js, /ajax\(|cart\/(?:add|update|change|clear)\.js/);
  const liquid = await readFile(
    "extensions/ocean-activity-identity/blocks/ocean-persistent-cart.liquid",
    "utf8",
  );
  assert.match(liquid, /customer.b2b\?/);
  assert.match(liquid, /current_company.id/);
  assert.doesNotMatch(liquid, /restore_enabled/);
});
test("proxy exige identidade, contexto nativo e rejeita operação de recuperação", async () => {
  process.env.OCEAN_TARGET_SHOP = shop;
  process.env.OCEAN_CART_ENABLED = "true";
  process.env.OCEAN_CART_AUDIENCE = "b2b";
  const handler = createCartProxy({
    authenticateProxy: async () => ({
      session: { shop },
      admin: adminProfile(profile()),
    }),
    store,
    controls: new CartControls(db, async () => 100_000_000),
  });
  const req = (body: any) =>
    new Request(
      `https://test/?shop=${shop}&logged_in_customer_id=1&timestamp=${Math.floor(Date.now() / 1000)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  assert.equal((await handler(req({ operation: "recover" }))).status, 400);
  assert.equal(
    (
      await handler(
        req({ operation: "read", companyId: "11", companyLocationId: "20" }),
      )
    ).status,
    403,
  );
  const allowed = await handler(
    req({ operation: "read", companyId: "10", companyLocationId: "20" }),
  );
  assert.equal(allowed.status, 200);
  assert.equal("items" in (await allowed.json()), false);
});
test("purge remove somente dados de carrinho após 7 dias", async () => {
  const id = customer();
  await save(id);
  const c = await store.read(owner(id));
  await db.persistentCart.update({
    where: { id: c!.id },
    data: { expiresAt: new Date(Date.now() - 1) },
  });
  const count = await db.session.count();
  await store.purge();
  assert.equal(await store.read(owner(id)), null);
  assert.equal(await db.session.count(), count);
});
test("24 — regressão real da ingestão e dos loaders de atividades, clientes e ficha", async () => {
  process.env.OCEAN_TARGET_SHOP = shop;
  process.env.OCEAN_INGESTION_ENABLED = "true";
  process.env.OCEAN_STOREFRONT_ORIGINS = "https://" + shop;
  const id = customer(),
    grant = "A".repeat(43);
  await db.customerIdentityGrant.create({
    data: {
      shop,
      customerId: id,
      tokenHash: hash(grant),
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  const eventId = "regression-" + randomUUID();
  const args = (extra = {}) => ({
    request: new Request("https://test.example.com/api/activity", {
      method: "POST",
      headers: {
        Origin: "https://" + shop,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        eventId,
        eventName: "product_added_to_cart",
        timestamp: new Date().toISOString(),
        clientId: "test-browser",
        customerId: id,
        identityGrant: grant,
        pageUrl: "https://" + shop + "/products/brinco",
        productId: "101",
        quantity: 2,
        ...extra,
      }),
    }),
    params: {},
    context: {},
    url: new URL("https://test.example.com/app"),
    pattern: "/app",
  });
  const first = await ingestActivity(args());
  assert.equal(first.status, 202);
  const replay = await ingestActivity(args());
  assert.equal(replay.status, 202);
  assert.equal(await db.activityEvent.count({ where: { eventId } }), 1);
  const anonymousId = "anonymous-" + randomUUID();
  await ingestActivity(
    args({ eventId: anonymousId, identityGrant: undefined }),
  );
  assert.equal(
    (
      await db.activityEvent.findUniqueOrThrow({
        where: { eventId: anonymousId },
      })
    ).customerIdVerified,
    false,
  );
  const denied = await ingestActivity(args({ identityGrant: "B".repeat(43) }));
  assert.equal(denied.status, 401);
  const request = new Request("https://test.example.com/app");
  const activities = await activityDashboard({
    request,
    params: {},
    context: {},
    url: new URL("https://test.example.com/app"),
    pattern: "/app",
  });
  const activity = activities.find((x) => x.id === eventId)!;
  assert.equal(activity.customer, "Cliente Regressão");
  assert.equal(activity.productTitle, "Produto de regressão");
  const customers = await customerList({
    request,
    params: {},
    context: {},
    url: new URL("https://test.example.com/app"),
    pattern: "/app",
  });
  assert.ok(customers.customers.some((x) => x.id === id));
  const detail = await customerDetail({
    request,
    params: { customerId: id },
    context: {},
    url: new URL("https://test.example.com/app"),
    pattern: "/app",
  });
  assert.equal(detail.counts.carts, 1);
  assert.equal(detail.customerId, id);
  assert.equal(await db.activityEvent.count(), 2);
});

test("23 — integração HTTP: SDK Shopify rejeita HMAC falso e handler ignora customerId fornecido no corpo", async () => {
  const offline = new Session({
    id: "offline_" + shop,
    shop,
    state: "",
    isOnline: false,
  });
  offline.accessToken = "offline-test-token";
  offline.scope = "read_customers,read_products";
  const sessions = {
    storeSession: async () => true,
    loadSession: async (id: string) =>
      id === offline.id ? offline : undefined,
    deleteSession: async () => true,
    deleteSessions: async () => true,
    findSessionsByShop: async () => [offline],
  };
  const sdk = shopifyApp({
    apiKey: "test-api-key",
    apiSecretKey: "test-api-secret",
    apiVersion: ApiVersion.July26,
    appUrl: "https://test.example.com",
    sessionStorage: sessions,
    distribution: AppDistribution.AppStore,
  });
  const id = customer();
  await save(id);
  process.env.OCEAN_CART_CUSTOMER_ALLOWLIST = id;
  const fakeAdmin = adminProfile(profile());
  const handler = createCartProxy({
    store,
    controls: new CartControls(db, async () => 100_000_000),
    authenticateProxy: async (request) => {
      const result = await sdk.authenticate.public.appProxy(request);
      return {
        session: result.session,
        admin: result.admin ? fakeAdmin : undefined,
      };
    },
  });
  process.env.OCEAN_CART_ENABLED = "true";
  process.env.OCEAN_CART_ORDER_WEBHOOK_READY = "false";
  process.env.OCEAN_CART_RESTORE_ENABLED = "false";
  process.env.OCEAN_TARGET_SHOP = shop;
  function request(
    signatureValid = true,
    body = {
      operation: "read",
      customerId: "attacker",
      companyId: "10",
      companyLocationId: "20",
    } as any,
    signedCustomerId = id,
  ) {
    const params = new URLSearchParams({
      shop,
      logged_in_customer_id: signedCustomerId,
      timestamp: String(Math.floor(Date.now() / 1000)),
      path_prefix: "/apps/ocean-activity",
      resource: "cart",
    });
    const message = [...params.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("");
    params.set(
      "signature",
      signatureValid
        ? createHmac("sha256", "test-api-secret").update(message).digest("hex")
        : "00".repeat(32),
    );
    return new Request("https://test.example.com/proxy/activity?" + params, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  let invalid: Response;
  try {
    invalid = await handler(request(false));
  } catch (error) {
    invalid = error as Response;
  }
  assert.ok(invalid!.status >= 400);
  const valid = await handler(request());
  assert.equal(valid.status, 200);
  const result = await valid.json();
  assert.equal(result.customerId, id);
  assert.equal("items" in result, false);
  assert.equal(valid.headers.get("Cache-Control"), "no-store, private");
  assert.equal((await handler(request(true, undefined, ""))).status, 401);
});

test("retorno por formulário preserva intenção explícita de remover todos os itens", async () => {
  const f = browserFixture();
  await f.controller.sync();
  f.controller.notifyMutation();
  f.setItems([]);
  const js = await readFile(
    "extensions/ocean-activity-identity/assets/ocean-persistent-cart.js",
    "utf8",
  );
  assert.match(js, /dirty = load\(\)\?\.owner === owner/);
  await f.controller.sync();
  assert.equal(f.writes(), 2);
});

test("gravações concorrentes preservam isolamento e apenas uma versão vence", async () => {
  const id = customer();
  await save(id);
  const attempts = await Promise.allSettled([
    save(id, 1, [line("101", 3)]),
    save(id, 1, [line("102", 7)]),
  ]);
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await store.read(owner(id)))?.version, 2);
});

test("retenção fixa de 7 dias e migração dos carrinhos existentes pela última movimentação", () => {
  assert.equal(RETENTION_MS, 7 * 86400000);
  assert.ok(existingRetentionMigrationPassed);
});
test("inclusão, quantidade e remoção renovam somente após alteração efetiva", async () => {
  const id = customer();
  await save(id);
  const original = (await store.read(owner(id)))!;
  const oldMovement = new Date(Date.now() - 2 * 86400000);
  await db.persistentCart.update({
    where: { id: original.id },
    data: {
      updatedAt: oldMovement,
      expiresAt: new Date(+oldMovement + RETENTION_MS),
    },
  });
  await store.read(owner(id));
  await cartReport(db, shop, new URLSearchParams());
  await save(id, 1, [{ ...line(), title: "Título atualizado", price: 999 }]);
  const readOnly = (await store.read(owner(id)))!;
  assert.equal(+readOnly.updatedAt, +oldMovement);
  assert.equal(+readOnly.expiresAt, +oldMovement + RETENTION_MS);
  await save(id, 1, [line(), line("102")]);
  const included = (await store.read(owner(id)))!;
  assert.ok(+included.updatedAt > +oldMovement);
  assert.equal(+included.expiresAt - +included.updatedAt, RETENTION_MS);
  await save(id, 2, [line("101", 5), line("102")]);
  const quantity = (await store.read(owner(id)))!;
  assert.equal(quantity.version, 3);
  assert.equal(+quantity.expiresAt - +quantity.updatedAt, RETENTION_MS);
  await save(id, 3, [line("101", 5)]);
  const removed = (await store.read(owner(id)))!;
  assert.equal(removed.version, 4);
  assert.equal(removed.pieces, 5);
  assert.equal(+removed.expiresAt - +removed.updatedAt, RETENTION_MS);
});
test("conteúdo idêntico vencido não renova prazo nem ressuscita o carrinho", async () => {
  const id = customer();
  await save(id);
  const cart = (await store.read(owner(id)))!;
  const last = new Date(Date.now() - 8 * 86400000);
  await db.persistentCart.update({
    where: { id: cart.id },
    data: { updatedAt: last, expiresAt: new Date(+last + RETENTION_MS) },
  });
  const result = await save(id, 1);
  assert.ok("unchanged" in result && result.unchanged);
  const after = (await store.read(owner(id)))!;
  assert.equal(+after.updatedAt, +last);
  assert.equal(+after.expiresAt, +last + RETENTION_MS);
  await store.purge();
  assert.equal(await store.read(owner(id)), null);
});
test("painel exclui vencidos dos indicadores, busca padrão e detalhes", async () => {
  const id = customer();
  await save(id, 0, [line()], { companyName: "Empresa Retenção" });
  const cart = (await store.read(owner(id)))!;
  const now = new Date();
  await db.persistentCart.update({
    where: { id: cart.id },
    data: { updatedAt: new Date(+now - RETENTION_MS), expiresAt: now },
  });
  const report = await cartReport(
    db,
    shop,
    new URLSearchParams({ company: "Empresa Retenção" }),
    now,
  );
  assert.equal(report.retentionDays, 7);
  assert.equal(report.total, 0);
  assert.equal(report.rows.length, 0);
});
test("login, navegação ou consulta com carrinho nativo antigo não recriam snapshot excluído", async () => {
  const f = browserFixture([line()], false);
  await f.controller.sync();
  await f.controller.sync();
  assert.equal(f.writes(), 0);
  f.setItems([line("101", 3)]);
  f.controller.notifyMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 1);
});
test("fronteira de 7 dias exclui apenas vencidos e preserva vínculos B2B dos demais", async () => {
  const expired = customer(),
    fresh = customer();
  await save(expired);
  await save(fresh);
  const now = new Date();
  const e = (await store.read(owner(expired)))!,
    f = (await store.read(owner(fresh)))!;
  await db.persistentCart.update({
    where: { id: e.id },
    data: { updatedAt: new Date(+now - RETENTION_MS), expiresAt: now },
  });
  await db.persistentCart.update({
    where: { id: f.id },
    data: {
      updatedAt: new Date(+now - RETENTION_MS + 1),
      expiresAt: new Date(+now + 1),
    },
  });
  await store.purge(now);
  assert.equal(await store.read(owner(expired)), null);
  const retained = await store.read(owner(fresh));
  assert.equal(retained?.companyId, "10");
  assert.equal(retained?.companyLocationId, "20");
  assert.equal(retained?.customerId, fresh);
});

test("propriedades e apresentação sem mudança de produto/quantidade preservam última movimentação", async () => {
  const id = customer();
  await save(id);
  const previous = (await store.read(owner(id)))!;
  const last = new Date(Date.now() - 2 * 86400000);
  await db.persistentCart.update({
    where: { id: previous.id },
    data: { updatedAt: last, expiresAt: new Date(+last + RETENTION_MS) },
  });
  await save(id, 1, [{ ...line(), properties: { gravacao: "Nome" } }]);
  const next = (await store.read(owner(id)))!;
  assert.equal(+next.updatedAt, +last);
  assert.equal(+next.expiresAt, +last + RETENTION_MS);
  assert.equal(JSON.parse(next.itemsJson)[0].properties.gravacao, "Nome");
});
test("evento de mutação sem alteração efetiva não recria snapshot vencido", async () => {
  const f = browserFixture([line()], false);
  await f.controller.sync();
  f.controller.notifyMutation();
  await f.controller.sync();
  assert.equal(f.writes(), 0);
});

test("origem exclusivamente pelo prefixo SKU, ignorando caixa e espaços nas extremidades", () => {
  for (const sku of [
    "INST-123",
    "inst-123",
    " InSt-123 ",
    "\tinst123\n",
    "INST",
  ])
    assert.equal(originForSku(sku), "CHINA");
  for (const sku of [
    "BR-123",
    " instXBrasil",
    "XINST123",
    "IN ST123",
    "  br123  ",
  ])
    assert.equal(
      originForSku(sku),
      sku.trim().toUpperCase().startsWith("INST") ? "CHINA" : "BRAZIL",
    );
  for (const sku of [undefined, null, "", "  ", "\t\n"])
    assert.equal(originForSku(sku), "UNKNOWN");
});
test("subtotais Brasil e China ignoram origem antiga, título e metadados", () => {
  const items = [
    {
      ...line("101", 2),
      sku: " inSt001 ",
      origin: "BRAZIL",
      title: "Brasil",
      price: 100,
    },
    {
      ...line("102", 3),
      sku: "BR002",
      origin: "CHINA",
      title: "China",
      price: 200,
    },
    { ...line("103", 4), sku: "  ", origin: "BRAZIL", price: 50 },
  ];
  const result = totals(items);
  assert.equal(result.chinaTotal, 200);
  assert.equal(result.brazilTotal, 600);
  assert.equal(result.total, 1000);
  assert.equal(result.pieces, 9);
});
test("salvamento persiste classificação canônica e subtotais sem confiar na origem recebida", async () => {
  const id = customer();
  await save(id, 0, [
    { ...line("101"), sku: " inst001 ", origin: "BRAZIL" },
    { ...line("102"), sku: "br002", origin: "CHINA" },
  ]);
  const cart = (await store.read(owner(id)))!;
  const items = JSON.parse(cart.itemsJson);
  assert.equal(items[0].origin, "CHINA");
  assert.equal(items[1].origin, "BRAZIL");
  assert.equal(cart.brazilTotal, 5000);
  assert.equal(cart.chinaTotal, 5000);
  assert.equal(cart.total, 10000);
});
test("filtros Todos/Brasil/China são locais, incluem não identificados apenas em Todos e não mutam itens", () => {
  const items = Object.freeze([
    Object.freeze({ ...line("101"), sku: " inst1 ", origin: "BRAZIL" }),
    Object.freeze({ ...line("102"), sku: " BR2 ", origin: "CHINA" }),
    Object.freeze({ ...line("103"), sku: "" }),
  ]);
  assert.equal(filterLinesByOrigin(items, "ALL"), items);
  assert.equal(filterLinesByOrigin(items, "BRAZIL").length, 1);
  assert.equal(filterLinesByOrigin(items, "BRAZIL")[0].variantId, "102");
  assert.equal(filterLinesByOrigin(items, "CHINA")[0].variantId, "101");
  assert.equal(items.length, 3);
  assert.equal(items[0].origin, "BRAZIL");
});
test("tabela contém filtro no cabeçalho, todos por padrão e identificação colorida acessível", () => {
  const html = renderToString(
    createElement(CartItemsTable, {
      items: [
        { ...line(), sku: " inst123 ", origin: "BRAZIL" },
        { ...line("102"), sku: "br123", origin: "CHINA" },
        { ...line("103"), sku: "" },
      ],
    }),
  );
  assert.match(html, /Filtrar produtos por origem/);
  assert.match(html, /<option value="ALL" selected="">Todos/);
  assert.match(html, /Origem não identificada/);
  assert.match(html, /Exibindo <!-- -->3<!-- --> de <!-- -->3/);
  assert.equal(originAppearance.BRAZIL.color, "#166534");
  assert.equal(originAppearance.CHINA.color, "#9a3412");
  assert.equal(originAppearance.UNKNOWN.color, "#4b5563");
});
test("correção de registros modifica apenas origem/subtotais e preserva retenção, vínculos e valor total", async () => {
  const id = customer();
  await save(id, 0, [
    { ...line("101"), sku: " inst001 ", origin: "BRAZIL" },
    { ...line("102"), sku: "br002", origin: "CHINA" },
  ]);
  const original = (await store.read(owner(id)))!;
  const legacy = JSON.parse(original.itemsJson);
  legacy[0].origin = "BRAZIL";
  legacy[1].origin = "CHINA";
  await db.persistentCart.update({
    where: { id: original.id },
    data: {
      itemsJson: JSON.stringify(legacy),
      brazilTotal: 0,
      chinaTotal: 10000,
    },
  });
  const before = (await store.read(owner(id)))!;
  const preview = await repairCartOrigins(db, shop);
  assert.ok(preview.needsChanges > 0);
  assert.equal((await store.read(owner(id)))!.itemsJson, before.itemsJson);
  const result = await repairCartOrigins(db, shop, true);
  assert.ok(result.updated > 0);
  const after = (await store.read(owner(id)))!;
  for (const key of Object.keys(before).filter(
    (key) => !["itemsJson", "brazilTotal", "chinaTotal"].includes(key),
  ))
    assert.deepEqual((after as any)[key], (before as any)[key], key);
  assert.equal(after.brazilTotal, 5000);
  assert.equal(after.chinaTotal, 5000);
  assert.deepEqual(
    JSON.parse(after.itemsJson).map((item: any) => {
      const copy = { ...item };
      delete copy.origin;
      return copy;
    }),
    legacy.map((item: any) => {
      const copy = { ...item };
      delete copy.origin;
      return copy;
    }),
  );
  const again = await repairCartOrigins(db, shop, true);
  assert.equal(again.updated, 0);
});
test("correção sinaliza soma inconsistente sem alterar valor total ou prazo", async () => {
  const id = customer();
  await save(id);
  const c = (await store.read(owner(id)))!;
  await db.persistentCart.update({
    where: { id: c.id },
    data: { total: c.total + 1 },
  });
  const before = (await store.read(owner(id)))!;
  const result = await repairCartOrigins(db, shop, true);
  assert.ok(result.inconsistentTotals >= 1);
  assert.deepEqual(await store.read(owner(id)), before);
});
test("correção é isolada por loja e não grava no Pixel", async () => {
  const events = await db.activityEvent.count(),
    grants = await db.customerIdentityGrant.count(),
    sessions = await db.session.count();
  const result = await repairCartOrigins(db, "unrelated.myshopify.com", true);
  assert.equal(result.reviewed, 0);
  assert.equal(await db.activityEvent.count(), events);
  assert.equal(await db.customerIdentityGrant.count(), grants);
  assert.equal(await db.session.count(), sessions);
});

test("correção concorrente não sobrescreve uma nova edição real do carrinho", async () => {
  const id = customer();
  await save(id);
  const original = (await store.read(owner(id)))!;
  const legacy = JSON.parse(original.itemsJson);
  legacy[0].origin = "CHINA";
  await db.persistentCart.update({
    where: { id: original.id },
    data: { itemsJson: JSON.stringify(legacy) },
  });
  let raced = false;
  const proxy = {
    persistentCart: {
      findMany: db.persistentCart.findMany.bind(db.persistentCart),
      updateMany: async (args: any) => {
        if (args.where.id === original.id && !raced) {
          raced = true;
          await save(id, original.version, [line("101", 7)]);
        }
        return db.persistentCart.updateMany(args);
      },
    },
  } as unknown as PrismaClient;
  const result = await repairCartOrigins(proxy, shop, true);
  assert.ok(result.conflicts >= 1);
  const after = (await store.read(owner(id)))!;
  assert.equal(after.pieces, 7);
  assert.equal(after.version, original.version + 1);
  assert.equal(JSON.parse(after.itemsJson)[0].origin, "BRAZIL");
});

function fakeDraftApi() {
  const state = {
    prices: new Map<string, number>(),
    stock: 100,
    tracked: true,
    policy: "DENY",
    available: true,
    active: true,
    linked: true,
    addressMissing: false,
    rejectCreate: false,
    failCalculate: false,
    timeoutCreate: false,
    topLevelError: false,
    discount: 0,
    creates: 0,
    calculateCalls: 0,
    inputs: [] as any[],
    native: [] as NativeDraft[],
    onCreate: null as null | (() => Promise<void>),
  };
  const admin: DraftAdmin = {
    graphql: async (query, options) => {
      const variables = options.variables as any;
      const purchase = (input: any) => ({
        company: { id: input.purchasingEntity.purchasingCompany.companyId },
        location: {
          id: input.purchasingEntity.purchasingCompany.companyLocationId,
        },
        contact: {
          id: input.purchasingEntity.purchasingCompany.companyContactId,
        },
      });
      const total = (input: any) =>
        input.lineItems.reduce(
          (sum: number, line: any) =>
            sum +
            (state.prices.get(line.variantId.split("/").pop()) ?? 2500) *
              line.quantity,
          0,
        );
      const money = (n: number) => ({
        presentmentMoney: { amount: (n / 100).toFixed(2), currencyCode: "BRL" },
      });
      if (query.includes("OceanDraftContext"))
        return Response.json({
          data: {
            customer: {
              id: variables.customer,
              displayName: "Comprador Fictício",
              companyContactProfiles: [
                {
                  id: "gid://shopify/CompanyContact/30",
                  company: {
                    id: "gid://shopify/Company/10",
                    name: "Empresa Fictícia",
                  },
                  roleAssignments: {
                    nodes: state.linked
                      ? [{ companyLocation: { id: variables.location } }]
                      : [],
                  },
                },
              ],
            },
            companyLocation: {
              id: variables.location,
              name: "Matriz Fictícia",
              company: { id: "gid://shopify/Company/10" },
              billingAddress: state.addressMissing
                ? null
                : {
                    address1: "Rua Fictícia, 1",
                    city: "São Paulo",
                    countryCode: "BR",
                    zip: "01001000",
                    zoneCode: "SP",
                    companyName: "Empresa Fictícia",
                  },
              shippingAddress: {
                address1: "Rua Fictícia, 2",
                city: "São Paulo",
                countryCode: "BR",
                zip: "01001000",
                zoneCode: "SP",
                companyName: "Empresa Fictícia",
              },
            },
          },
        });
      if (query.includes("OceanDraftVariants"))
        return Response.json({
          data: {
            nodes: variables.ids.map((id: string) => ({
              id,
              title: "Dourado",
              sku: id.endsWith("/102") ? " inst102 " : "BR101",
              availableForSale: state.available,
              inventoryQuantity: state.stock,
              inventoryPolicy: state.policy,
              inventoryItem: { tracked: state.tracked },
              product: {
                id: "gid://shopify/Product/" + id.split("/").pop(),
                title: "Produto Fictício",
                status: state.active ? "ACTIVE" : "DRAFT",
              },
            })),
          },
        });
      if (query.includes("OceanDraftCalculate")) {
        state.calculateCalls++;
        if (state.failCalculate) throw new Error("API calculate unavailable");
        const input = variables.input;
        return Response.json({
          data: {
            draftOrderCalculate: {
              userErrors: [],
              calculatedDraftOrder: {
                purchasingEntity: purchase(input),
                totalPriceSet: money(total(input)),
                totalDiscountsSet: money(state.discount),
                lineItems: input.lineItems.map((line: any) => ({
                  uuid: line.uuid,
                  quantity: line.quantity,
                  variant: { id: line.variantId },
                  originalUnitPriceSet: money(
                    state.prices.get(line.variantId.split("/").pop()) ?? 2500,
                  ),
                })),
                warnings: [],
                alerts: [],
              },
            },
          },
        });
      }
      if (query.includes("OceanCartDraftCreate")) {
        state.creates++;
        const input = variables.input;
        state.inputs.push(input);
        if (state.rejectCreate)
          return Response.json({
            data: {
              draftOrderCreate: {
                draftOrder: null,
                userErrors: [
                  { message: "Permissão ou estoque alterado na Shopify" },
                ],
              },
            },
          });
        if (state.onCreate) await state.onCreate();
        const draft: NativeDraft = {
          id: "gid://shopify/DraftOrder/" + (1000 + state.creates),
          name: "#D" + (1000 + state.creates),
          purchasingEntity: purchase(input),
          customAttributes: input.customAttributes,
          totalPriceSet: money(total(input)),
        };
        state.native.push(draft);
        if (state.timeoutCreate) throw new Error("Response lost after commit");
        if (state.topLevelError)
          return Response.json({
            errors: [{ message: "INTERNAL_SERVER_ERROR" }],
            data: null,
          });
        return Response.json({
          data: { draftOrderCreate: { draftOrder: draft, userErrors: [] } },
        });
      }
      if (query.includes("OceanCartDraftFind"))
        return Response.json({
          data: { draftOrders: { nodes: state.native } },
        });
      throw new Error("Unexpected draft API operation");
    },
  };
  return { state, admin };
}
async function prepareDraft(lines = [line()]) {
  const id = customer();
  await save(id, 0, lines);
  const cart = (await store.read(owner(id)))!;
  const service = new CartDraftService(db, async () => 100_000_000),
    api = fakeDraftApi();
  return { id, cart, service, ...api };
}
async function draftPreview(f: Awaited<ReturnType<typeof prepareDraft>>) {
  const result = await f.service.preview(
    shop,
    f.cart.id,
    f.cart.version,
    "88",
    f.admin,
  );
  assert.equal(result.kind, "preview");
  return result as Extract<DraftActionResult, { kind: "preview" }>;
}
for (const [label, lines] of [
  ["Brasil", [line()]],
  ["China", [line("102", 3)]],
  ["misto", [line(), line("102", 3)]],
] as const) {
  test(
    "rascunho " +
      label +
      " transfere todos os IDs, vínculo B2B, endereços e preços nativos sem efeitos adicionais",
    async () => {
      const f = await prepareDraft([...lines]);
      const before = (await store.read(owner(f.id)))!;
      const preview = await draftPreview(f);
      const result = await f.service.create(
        shop,
        f.cart.id,
        1,
        "88",
        preview.previewKey,
        true,
        f.admin,
      );
      assert.equal(result.kind, "success");
      assert.equal(f.state.creates, 1);
      const input = f.state.inputs[0];
      assert.equal(input.lineItems.length, lines.length);
      assert.equal(
        input.purchasingEntity.purchasingCompany.companyId,
        "gid://shopify/Company/10",
      );
      assert.equal(
        input.purchasingEntity.purchasingCompany.companyLocationId,
        "gid://shopify/CompanyLocation/20",
      );
      assert.equal(
        input.purchasingEntity.purchasingCompany.companyContactId,
        "gid://shopify/CompanyContact/30",
      );
      assert.equal(input.billingAddress.address1, "Rua Fictícia, 1");
      assert.equal(input.shippingAddress.address1, "Rua Fictícia, 2");
      assert.equal(input.acceptAutomaticDiscounts, false);
      assert.deepEqual(input.discountCodes, []);
      assert.equal(input.reserveInventoryUntil, null);
      assert.equal(input.visibleToCustomer, false);
      assert.equal(input.shippingLine, undefined);
      assert.equal(input.appliedDiscount, undefined);
      assert.ok(
        input.lineItems.every(
          (x: any) =>
            x.originalUnitPriceWithCurrency === undefined &&
            x.priceOverride === undefined,
        ),
      );
      assert.deepEqual(await store.read(owner(f.id)), before);
      const report = await cartReport(
        db,
        shop,
        new URLSearchParams({ customer: "Cliente " + f.id }),
      );
      assert.equal(report.rows[0].displayStatus, "DRAFT_GENERATED");
      assert.equal(report.rows[0].draft?.hasChanges, false);
    },
  );
}
test("divergência de preço B2B aparece antes da criação e exige confirmação explícita", async () => {
  const f = await prepareDraft();
  f.state.prices.set("101", 2000);
  const preview = await draftPreview(f);
  assert.equal(preview.preview.lines[0].currentPrice, 2000);
  assert.equal(preview.preview.lines[0].savedPrice, 2500);
  assert.match(preview.preview.warnings.join(" "), /Preço/);
  await assert.rejects(
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      false,
      f.admin,
    ),
    { status: 422 },
  );
  assert.equal(f.state.creates, 0);
  assert.equal(
    (
      await f.service.create(
        shop,
        f.cart.id,
        1,
        "88",
        preview.previewKey,
        true,
        f.admin,
      )
    ).kind,
    "success",
  );
  assert.equal((await store.read(owner(f.id)))?.total, 5000);
});
test("preço ou estoque alterado após a confirmação requer nova revisão, sem criar", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  f.state.prices.set("101", 2100);
  const result = await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  assert.equal(result.kind, "preview");
  assert.equal(f.state.creates, 0);
  assert.notEqual((result as any).previewKey, preview.previewKey);
});
test("estoque insuficiente com política DENY, variante indisponível ou empresa desvinculada bloqueiam criação", async () => {
  const f = await prepareDraft();
  f.state.stock = 1;
  await assert.rejects(draftPreview(f), { status: 422 });
  f.state.stock = 100;
  f.state.available = false;
  await assert.rejects(draftPreview(f), { status: 422 });
  f.state.available = true;
  f.state.linked = false;
  await assert.rejects(draftPreview(f), { status: 422 });
  assert.equal(f.state.creates, 0);
});
test("política nativa CONTINUE sinaliza pendência e estoque não controlado não é inventado", async () => {
  const f = await prepareDraft();
  f.state.stock = 0;
  f.state.policy = "CONTINUE";
  const preview = await draftPreview(f);
  assert.match(preview.preview.warnings.join(" "), /permite venda sem estoque/);
  f.state.policy = "DENY";
  f.state.tracked = false;
  assert.equal((await draftPreview(f)).preview.lines[0].tracked, false);
});
test("endereço incompleto, assinatura e desconto não solicitado são bloqueados sem criar", async () => {
  const f = await prepareDraft();
  f.state.addressMissing = true;
  await assert.rejects(draftPreview(f), { status: 422 });
  f.state.addressMissing = false;
  f.state.discount = 100;
  await assert.rejects(draftPreview(f), { status: 422 });
  assert.equal(f.state.creates, 0);
});
test("mesma versão não gera duplicados após clique repetido ou requisições concorrentes", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  const attempts = await Promise.allSettled([
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      true,
      f.admin,
    ),
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      true,
      f.admin,
    ),
  ]);
  assert.ok(attempts.some((x) => x.status === "fulfilled"));
  assert.equal(f.state.creates, 1);
  assert.equal(
    (
      await f.service.create(
        shop,
        f.cart.id,
        1,
        "88",
        preview.previewKey,
        true,
        f.admin,
      )
    ).kind,
    "success",
  );
  assert.equal(f.state.creates, 1);
  assert.equal(
    await db.cartDraftAttempt.count({ where: { cartId: f.cart.id } }),
    1,
  );
});
test("timeout após criação não repete mutation; reconciliação recupera ID e número nativos", async () => {
  const f = await prepareDraft();
  f.state.timeoutCreate = true;
  const preview = await draftPreview(f);
  const result = await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  assert.equal(result.kind, "pending");
  assert.equal(
    (
      await f.service.create(
        shop,
        f.cart.id,
        1,
        "88",
        preview.previewKey,
        true,
        f.admin,
      )
    ).kind,
    "pending",
  );
  assert.equal(f.state.creates, 1);
  const reconciled = await f.service.reconcile(shop, f.cart.id, 1, f.admin);
  assert.equal(reconciled.kind, "success");
  assert.equal((reconciled as any).draft.name, "#D1001");
  assert.match((reconciled as any).draft.url, /\/draft_orders\/1001$/);
  assert.equal(f.state.creates, 1);
});
test("resultado incerto não localizado continua bloqueado; erros GraphQL não disparam nova criação", async () => {
  const f = await prepareDraft();
  f.state.topLevelError = true;
  const preview = await draftPreview(f);
  assert.equal(
    (
      await f.service.create(
        shop,
        f.cart.id,
        1,
        "88",
        preview.previewKey,
        true,
        f.admin,
      )
    ).kind,
    "pending",
  );
  f.state.native = [];
  assert.equal(
    (await f.service.reconcile(shop, f.cart.id, 1, f.admin)).kind,
    "pending",
  );
  assert.equal(
    (await f.service.preview(shop, f.cart.id, 1, "88", f.admin)).kind,
    "pending",
  );
  assert.equal(f.state.creates, 1);
});
test("recusa explícita da API não marca sucesso e permite nova validação", async () => {
  const f = await prepareDraft();
  f.state.rejectCreate = true;
  const preview = await draftPreview(f);
  await assert.rejects(
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      true,
      f.admin,
    ),
    { status: 422 },
  );
  assert.equal(
    (
      await db.cartDraftAttempt.findFirstOrThrow({
        where: { cartId: f.cart.id },
      })
    ).stage,
    "FAILED",
  );
  f.state.rejectCreate = false;
  const retry = await draftPreview(f);
  assert.equal(
    (
      await f.service.create(
        shop,
        f.cart.id,
        1,
        "88",
        retry.previewKey,
        true,
        f.admin,
      )
    ).kind,
    "success",
  );
});
test("edição posterior preserva rascunho, sinaliza alterações e permite novo rascunho da nova versão", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  await save(f.id, 1, [line("101", 8)]);
  const current = (await store.read(owner(f.id)))!;
  const report = await cartReport(
    db,
    shop,
    new URLSearchParams({ customer: "Cliente " + f.id }),
  );
  assert.equal(report.rows[0].draft?.hasChanges, true);
  assert.equal(report.rows[0].draft?.cartVersion, 1);
  assert.equal(
    (
      await db.cartDraftAttempt.findFirstOrThrow({
        where: { cartId: f.cart.id },
      })
    ).expiresAt.getTime(),
    current.expiresAt.getTime(),
  );
  const second = await f.service.preview(shop, f.cart.id, 2, "88", f.admin);
  assert.equal(second.kind, "preview");
  assert.equal(
    (
      await f.service.create(
        shop,
        f.cart.id,
        2,
        "88",
        (second as any).previewKey,
        true,
        f.admin,
      )
    ).kind,
    "success",
  );
  assert.equal(f.state.creates, 2);
});
test("edição antes da criação invalida confirmação; edição durante a API é sinalizada sem sobrescrita", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  await save(f.id, 1, [line("101", 5)]);
  await assert.rejects(
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      true,
      f.admin,
    ),
    { status: 409 },
  );
  assert.equal(f.state.creates, 0);
  const second = await f.service.preview(shop, f.cart.id, 2, "88", f.admin);
  f.state.onCreate = async () => {
    await save(f.id, 2, [line("101", 9)]);
  };
  const result = await f.service.create(
    shop,
    f.cart.id,
    2,
    "88",
    (second as any).previewKey,
    true,
    f.admin,
  );
  assert.equal(result.kind, "success");
  assert.equal((result as any).draft.hasChanges, true);
  assert.equal((await store.read(owner(f.id)))?.pieces, 9);
});
test("prévia expirada, outro administrador, outra loja e carrinho vencido não autorizam criação", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  await assert.rejects(
    f.service.create(
      shop,
      f.cart.id,
      1,
      "99",
      preview.previewKey,
      true,
      f.admin,
    ),
    { status: 409 },
  );
  await assert.rejects(
    f.service.preview("foreign.myshopify.com", f.cart.id, 1, "88", f.admin),
    { status: 404 },
  );
  await db.cartDraftAttempt.updateMany({
    where: { cartId: f.cart.id },
    data: { previewExpiresAt: new Date(0) },
  });
  await assert.rejects(
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      true,
      f.admin,
    ),
    { status: 409 },
  );
  await db.persistentCart.update({
    where: { id: f.cart.id },
    data: { expiresAt: new Date(0) },
  });
  await assert.rejects(f.service.preview(shop, f.cart.id, 1, "88", f.admin), {
    status: 404,
  });
  assert.equal(f.state.creates, 0);
});
test("falha de cálculo não cria tentativa externa nem altera o carrinho", async () => {
  const f = await prepareDraft();
  f.state.failCalculate = true;
  const before = await store.read(owner(f.id));
  await assert.rejects(draftPreview(f));
  assert.equal(f.state.creates, 0);
  assert.deepEqual(await store.read(owner(f.id)), before);
});
test("permissão individual online, escopo nativo e allowlist opcional são obrigatórios", () => {
  process.env.OCEAN_TARGET_SHOP = shop;
  process.env.OCEAN_CART_DRAFT_ENABLED = "true";
  delete process.env.OCEAN_CART_DRAFT_ADMIN_ALLOWLIST;
  const verified = {
    session: { shop, scope: "read_products,read_customers,write_draft_orders" },
    sessionToken: { sub: "88" },
  };
  assert.equal(requireDraftActor(verified), "88");
  assert.throws(
    () => requireDraftActor({ ...verified, sessionToken: undefined }),
    { status: 403 },
  );
  assert.throws(
    () =>
      requireDraftActor({
        ...verified,
        session: { shop, scope: "read_draft_orders" },
      }),
    { status: 403 },
  );
  assert.throws(() => assertOnlineDraftAccess({ isOnline: false }, "88"), {
    status: 403,
  });
  assert.throws(
    () =>
      assertOnlineDraftAccess(
        {
          isOnline: true,
          onlineAccessInfo: {
            associated_user: { id: 88 },
            associated_user_scope: "read_draft_orders",
          },
        },
        "88",
      ),
    { status: 403 },
  );
  assert.throws(
    () =>
      assertOnlineDraftAccess(
        {
          isOnline: true,
          onlineAccessInfo: {
            associated_user: { id: 99 },
            associated_user_scope: "write_draft_orders",
          },
        },
        "88",
      ),
    { status: 403 },
  );
  assertOnlineDraftAccess(
    {
      isOnline: true,
      onlineAccessInfo: {
        associated_user: { id: 88 },
        associated_user_scope: "write_draft_orders",
      },
    },
    "88",
  );
  process.env.OCEAN_CART_DRAFT_ADMIN_ALLOWLIST = "99";
  assert.throws(() => requireDraftActor(verified), { status: 403 });
  delete process.env.OCEAN_CART_DRAFT_ADMIN_ALLOWLIST;
  process.env.OCEAN_CART_DRAFT_ENABLED = "false";
  assert.throws(() => requireDraftActor(verified), { status: 503 });
});
test("endpoint administrativo ignora filtro de origem e produtos enviados no cliente", async () => {
  const f = await prepareDraft([line(), line("102")]);
  const action = createDraftAction({
    authenticateAdmin: async () => ({ session: { shop } }),
    onlineAdmin: async () => ({ actorId: "88", admin: f.admin }),
    service: f.service,
  });
  const request = (fields: any, origin = "https://test.example.com") =>
    new Request("https://test.example.com/app/carrinhos/rascunho", {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        cartId: f.cart.id,
        cartVersion: "1",
        ...fields,
      }),
    });
  const response = await action({
    request: request({ intent: "preview", origin: "CHINA", items: "[]" }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.preview.lines.length, 2);
  assert.equal(f.state.creates, 0);
  assert.equal(
    (
      await action({
        request: request({
          intent: "create",
          previewKey: body.previewKey,
          acknowledged: "true",
        }),
      })
    ).status,
    200,
  );
  assert.equal(f.state.inputs[0].lineItems.length, 2);
  assert.equal(
    (
      await action({
        request: request({ intent: "preview" }, "https://evil.example.com"),
      })
    ).status,
    403,
  );
});
test("retenção e exclusão LGPD do carrinho também removem referências locais de rascunho sem tocar no Pixel", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  const events = await db.activityEvent.count(),
    grants = await db.customerIdentityGrant.count();
  await store.redact(shop, f.id);
  assert.equal(
    await db.cartDraftAttempt.count({ where: { cartId: f.cart.id } }),
    0,
  );
  assert.equal(await db.activityEvent.count(), events);
  assert.equal(await db.customerIdentityGrant.count(), grants);
});

test("tentativa incerta de versão anterior continua sinalizada e pode ser reconciliada após edição", async () => {
  const f = await prepareDraft();
  f.state.timeoutCreate = true;
  const preview = await draftPreview(f);
  await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  await save(f.id, 1, [line("101", 7)]);
  const blocked = await f.service.preview(shop, f.cart.id, 2, "88", f.admin);
  assert.equal(blocked.kind, "pending");
  const report = await cartReport(
    db,
    shop,
    new URLSearchParams({ customer: "Cliente " + f.id }),
  );
  assert.equal(report.rows[0].draftPending, true);
  assert.equal(report.rows[0].draftPendingVersion, 1);
  const result = await f.service.reconcile(shop, f.cart.id, 1, f.admin);
  assert.equal(result.kind, "success");
  assert.equal((result as any).draft.hasChanges, true);
  assert.equal(f.state.creates, 1);
});

test("mudança de estoque na reconfirmação bloqueia a criação e mudança de preço no retorno exige revisão", async () => {
  const f = await prepareDraft();
  let preview = await draftPreview(f);
  f.state.stock = 0;
  await assert.rejects(
    f.service.create(
      shop,
      f.cart.id,
      1,
      "88",
      preview.previewKey,
      true,
      f.admin,
    ),
    { status: 422 },
  );
  assert.equal(f.state.creates, 0);
  f.state.stock = 100;
  preview = await draftPreview(f);
  f.state.onCreate = async () => {
    f.state.prices.set("101", 2700);
  };
  const result = await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  assert.equal(result.kind, "success");
  assert.match((result as any).draft.message, /difere/);
  const record = await db.cartDraftAttempt.findFirstOrThrow({
    where: { cartId: f.cart.id },
  });
  assert.equal(record.previewJson, "");
  assert.equal(record.draftTotal, 5400);
  assert.equal((await store.read(owner(f.id)))?.total, 5000);
});
test("limpeza por retenção remove referências de rascunho e mantém os eventos do Pixel", async () => {
  const f = await prepareDraft();
  const preview = await draftPreview(f);
  await f.service.create(
    shop,
    f.cart.id,
    1,
    "88",
    preview.previewKey,
    true,
    f.admin,
  );
  const events = await db.activityEvent.count();
  await db.persistentCart.update({
    where: { id: f.cart.id },
    data: { expiresAt: new Date(0) },
  });
  await store.purge();
  assert.equal(
    await db.cartDraftAttempt.count({ where: { cartId: f.cart.id } }),
    0,
  );
  assert.equal(await db.activityEvent.count(), events);
});

test("limite nativo de 499 linhas é validado sem truncar o carrinho salvo de 500 linhas", async () => {
  const many = Array.from({ length: 500 }, (_, i) =>
    line(String(10000 + i), 1),
  );
  const f = await prepareDraft(many);
  await assert.rejects(draftPreview(f), { status: 422 });
  assert.equal(f.state.creates, 0);
  assert.equal(
    JSON.parse((await store.read(owner(f.id)))!.itemsJson).length,
    500,
  );
});

test("repaginação mantém a mesma consulta de atividades no Painel e no histórico", () => {
  assert.equal(activityHistory, activityDashboard);
});

test("lista de rascunhos isola lojas, exclui tentativas sem sucesso e vencidas, e não expõe dados de autorização", async () => {
  const id = customer();
  await save(id);
  const cart = await db.persistentCart.findFirstOrThrow({ where: owner(id) });
  const prefix = "visual-" + randomUUID();
  const base = {
    shop,
    cartId: cart.id,
    customerId: id,
    generation: cart.generation,
    contentHash: cart.contentHash,
    stage: "SUCCESS",
    actorId: "ator-privado",
    previewKey: "segredo-nao-serializar",
    previewHash: "hash-privado",
    previewJson: '{"private":"nao-serializar"}',
    previewExpiresAt: new Date(),
    draftId: "gid://shopify/DraftOrder/901",
    draftName: "#D901",
    draftTotal: 5000,
    expiresAt: new Date(Date.now() + 86400000),
  };
  try {
    for (const [suffix, extra] of [
      ["success", { cartVersion: 1 }],
      ["pending", { cartVersion: 2, stage: "UNKNOWN" }],
      ["failed", { cartVersion: 3, stage: "FAILED" }],
      ["expired", { cartVersion: 4, expiresAt: new Date(Date.now() - 1) }],
      ["other-shop", { cartVersion: 5, shop: "other.myshopify.com" }],
    ] as const)
      await db.cartDraftAttempt.create({
        data: { ...base, id: prefix + suffix, ...extra },
      });
    const args = {
      request: new Request("https://test.example.com/app/rascunhos"),
      params: {},
      context: {},
      url: new URL("https://test.example.com/app/rascunhos"),
      pattern: "/app/rascunhos",
    };
    const before = await db.cartDraftAttempt.count();
    const result = await draftList(args);
    const rows = result.rows.filter((r) => r.id.startsWith(prefix));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, "#D901");
    assert.equal(rows[0].total, 5000);
    assert.equal(
      rows[0].url,
      "https://admin.shopify.com/store/ocean-activity-dev/draft_orders/901",
    );
    assert.equal(rows[0].hasChanges, false);
    for (const secret of [
      "previewKey",
      "previewHash",
      "previewJson",
      "ator-privado",
      "segredo-nao-serializar",
    ])
      assert.equal(JSON.stringify(result).includes(secret), false);
    assert.equal(await db.cartDraftAttempt.count(), before);
    await db.persistentCart.update({
      where: { id: cart.id },
      data: { generation: "nova-geracao" },
    });
    assert.equal(
      (await draftList(args)).rows.find((r) => r.id === prefix + "success")
        ?.hasChanges,
      true,
    );
    await db.persistentCart.update({
      where: { id: cart.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    assert.equal(
      (await draftList(args)).rows.some((r) => r.id === prefix + "success"),
      false,
    );
    for (const page of ["0", "-1", "1.5", "1e2", "10000", "x"])
      await assert.rejects(
        () =>
          draftList({
            ...args,
            request: new Request(
              "https://test.example.com/app/rascunhos?page=" + page,
            ),
          }),
        (e: unknown) => e instanceof Response && e.status === 400,
      );
  } finally {
    await db.persistentCart.delete({ where: { id: cart.id } });
  }
});

test("rascunhos paginam sem repetir registros e mantêm valor ausente como indisponível", async () => {
  const id = customer();
  await save(id);
  const cart = await db.persistentCart.findFirstOrThrow({ where: owner(id) });
  const now = new Date();
  try {
    for (let i = 0; i < 26; i++)
      await db.cartDraftAttempt.create({
        data: {
          shop,
          cartId: cart.id,
          customerId: id,
          generation: cart.generation,
          cartVersion: i + 1,
          contentHash: cart.contentHash,
          stage: "SUCCESS",
          actorId: "fixture",
          previewKey: "fixture",
          previewHash: "fixture",
          previewJson: "{}",
          previewExpiresAt: now,
          draftId: `gid://shopify/DraftOrder/${902 + i}`,
          draftName: `#D${902 + i}`,
          draftTotal: null,
          createdAt: new Date(+now + i * 1000),
          expiresAt: new Date(+now + 86400000),
        },
      });
    const args = (page: number) => ({
      request: new Request(
        `https://test.example.com/app/rascunhos?page=${page}`,
      ),
      params: {},
      context: {},
      url: new URL("https://test.example.com/app/rascunhos"),
      pattern: "/app/rascunhos",
    });
    const first = await draftList(args(1)),
      second = await draftList(args(2));
    assert.equal(first.rows.length, 25);
    assert.ok(second.rows.length >= 1);
    assert.ok(
      first.rows.every(
        (row) => !second.rows.some((other) => other.id === row.id),
      ),
    );
    assert.ok(
      first.rows
        .filter((r) => r.cartId === cart.id)
        .every((row) => row.total === null),
    );
  } finally {
    await db.persistentCart.delete({ where: { id: cart.id } });
  }
});

test("Configurações reutiliza controles e retenção sem gravar dados nem eventos do Pixel", async () => {
  const args = {
    request: new Request("https://test.example.com/app/configuracoes"),
    params: {},
    context: {},
    url: new URL("https://test.example.com/app/configuracoes"),
    pattern: "/app/configuracoes",
  };
  const before = {
    carts: await db.persistentCart.count(),
    controls: await db.cartControl.findMany(),
    events: await db.activityEvent.count(),
  };
  const result = await settingsPage(args);
  assert.equal(result.report.retentionDays, 7);
  assert.equal(typeof result.control.enabled, "boolean");
  assert.deepEqual(
    {
      carts: await db.persistentCart.count(),
      controls: await db.cartControl.findMany(),
      events: await db.activityEvent.count(),
    },
    before,
  );
});

test("rota já publicada de todos os produtos preserva paginação, identidade verificada e isolamento por loja", async () => {
  const id = customer(),
    prefix = "products-visual-" + randomUUID();
  try {
    for (let i = 0; i < 38; i++)
      await db.activityEvent.create({
        data: {
          eventId: prefix + i,
          shop,
          customerId: id,
          customerIdVerified: true,
          eventName: "product_viewed",
          productId: String(900000 + i),
          occurredAt: new Date(),
        },
      });
    await db.activityEvent.create({
      data: {
        eventId: prefix + "anonymous",
        shop,
        customerId: id,
        customerIdVerified: false,
        eventName: "product_viewed",
        productId: "9999991",
        occurredAt: new Date(),
      },
    });
    await db.activityEvent.create({
      data: {
        eventId: prefix + "other-shop",
        shop: "other.myshopify.com",
        customerId: id,
        customerIdVerified: true,
        eventName: "product_viewed",
        productId: "9999992",
        occurredAt: new Date(),
      },
    });
    const args = (page: string) => ({
      request: new Request(
        `https://test.example.com/app/clientes/${id}/produtos?page=${page}`,
      ),
      params: { customerId: id },
      context: {},
      url: new URL("https://test.example.com/app"),
      pattern: "/app/clientes/:customerId/produtos",
    });
    const first = await customerProducts(args("1")),
      second = await customerProducts(args("2"));
    assert.equal(first.products.length, 36);
    assert.equal(first.hasNext, true);
    assert.equal(second.products.length, 2);
    assert.equal(second.hasNext, false);
    assert.equal(
      new Set([...first.products, ...second.products].map((p) => p.id)).size,
      38,
    );
    assert.ok(
      [...first.products, ...second.products].every(
        (p) => Number(p.id) >= 900000 && Number(p.id) <= 900037,
      ),
    );
    for (const page of ["0", "-1", "1.5"])
      await assert.rejects(
        () => customerProducts(args(page)),
        (error: unknown) => error instanceof Response && error.status === 400,
      );
  } finally {
    await db.activityEvent.deleteMany({
      where: { eventId: { startsWith: prefix } },
    });
  }
});
