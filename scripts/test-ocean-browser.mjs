import process from "node:process";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
if (!process.env.OCEAN_TEST_PLAYWRIGHT || !process.env.OCEAN_TEST_AXE)
  throw new Error(
    "Informe OCEAN_TEST_PLAYWRIGHT e OCEAN_TEST_AXE com as instalações temporárias de teste.",
  );
const { chromium } = await import(
  pathToFileURL(process.env.OCEAN_TEST_PLAYWRIGHT).href
);
const base = process.env.OCEAN_PREVIEW_URL || "http://127.0.0.1:4319";
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const output = "docs/visual-review";
await mkdir(output, { recursive: true });
let preview;
if (process.env.OCEAN_PREVIEW_BACKUP) {
  preview = spawn(process.execPath, ["scripts/preview-ocean.mjs"], {
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    let log = "";
    preview.stdout.on("data", (data) => {
      log += data;
      if (log.includes("Prévia local somente para consulta:")) resolve();
    });
    preview.stderr.on("data", (data) => {
      log += data;
    });
    preview.on("exit", (code) =>
      reject(new Error(`Prévia interrompida (${code}): ${log}`)),
    );
  });
}
const browser = await chromium.launch({ headless: true });
const errors = [],
  unexpected = [],
  audits = [];
const page = await browser.newPage({
  viewport: { width: 1586, height: 1000 },
  deviceScaleFactor: 1,
  bypassCSP: true,
});
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (req) => {
  if (req.method() !== "GET")
    unexpected.push({ method: req.method(), url: req.url() });
});
await page.route("**/*", (route) => {
  const req = route.request();
  if (new URL(req.url()).origin !== base && req.resourceType() !== "image") {
    unexpected.push({ external: req.url() });
    return route.abort();
  }
  return route.continue();
});
const get = async (path) => {
  const response = await page.request.get(
    base + "/__data?path=" + encodeURIComponent(path),
  );
  assert.equal(response.status(), 200, await response.text());
  return response.json();
};
try {
  const activities = await get("/app");
  const cartData = await get("/app/carrinhos");
  const customerData = await get("/app/clientes");
  assert.ok(
    activities.length &&
      cartData.report.rows.length &&
      customerData.customers.length,
    "O snapshot deve possuir dados reais para as capturas",
  );
  const cartId = cartData.report.rows[0].id;
  const customerId = (
    customerData.customers.find(
      (c) => c.productViews > 0 && c.cartEvents > 0,
    ) ?? customerData.customers[0]
  ).id;
  const sections = [
    ["01-painel", "/app", "Painel"],
    ["02-carrinhos", "/app/carrinhos", "Central de carrinhos"],
    ["03-atividades", "/app/atividades", "Monitoramento de atividades"],
    ["04-clientes", "/app/clientes", "Clientes monitorados"],
    ["05-rascunhos", "/app/rascunhos", "Rascunhos"],
    ["06-configuracoes", "/app/configuracoes", "Configurações"],
    [
      "07-carrinho-detalhes",
      `/app/carrinhos?cart=${cartId}`,
      "Detalhes do carrinho",
    ],
    ["08-cliente-detalhes", `/app/clientes/${customerId}`, null],
    [
      "09-produtos-cliente",
      `/app/clientes/${customerId}/produtos`,
      "Todos os produtos com interação",
    ],
  ];
  for (const [name, path, heading] of sections) {
    await page.setViewportSize({ width: 1586, height: 1000 });
    await page.goto(base + path);
    await page.locator(".oa-page h1").waitFor();
    if (heading) assert.equal(await page.locator("h1").innerText(), heading);
    await page.locator(".oa-sidebar").waitFor({ state: "visible" });
    assert.deepEqual(
      await page
        .locator('nav[aria-label="Menu principal"] .oa-nav-link')
        .allTextContents(),
      [
        "Painel",
        "Carrinhos",
        "Atividades",
        "Clientes monitorados",
        "Rascunhos",
        "Configurações",
      ],
    );
    assert.equal(await page.locator(".oa-nav-link.is-active").count(), 1);
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
    await page.addScriptTag({ path: process.env.OCEAN_TEST_AXE });
    const audit = await page.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      });
      return result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      }));
    });
    audits.push({ section: name, violations: audit });
    await writeFile(
      output + "/accessibility-results.json",
      JSON.stringify(audits, null, 2),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.getByRole("button", { name: "Abrir menu" }).isVisible(),
      true,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
      `Overflow global em ${name}`,
    );
    await page.screenshot({
      path: `${output}/${name}-mobile.png`,
      fullPage: true,
    });
    const mobileAudit = await page.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      });
      return result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      }));
    });
    audits.push({ section: name + "-mobile", violations: mobileAudit });
    await writeFile(
      output + "/accessibility-results.json",
      JSON.stringify(audits, null, 2),
    );
  }
  await page.goto(base + "/app/atividades");
  await page.getByLabel("Selecionar evento").waitFor();
  await page.getByLabel("Selecionar evento").selectOption("product_viewed");
  assert.equal(
    await page
      .getByRole("table", { name: "Histórico de atividades", exact: true })
      .locator("tbody tr")
      .count(),
    activities.filter((a) => a.event === "product_viewed").length,
  );
  await page
    .getByLabel("Pesquisar cliente ou produto")
    .fill("sem-resultado-ocean-visual");
  await page
    .getByText("Nenhuma atividade encontrada.", { exact: true })
    .waitFor();
  await page.screenshot({
    path: output + "/atividades-sem-resultados.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Limpar", exact: true }).click();
  assert.equal(
    await page
      .getByRole("table", { name: "Histórico de atividades", exact: true })
      .locator("tbody tr")
      .count(),
    activities.length,
  );
  await page.goto(base + "/app/clientes");
  await page
    .getByLabel("Nome, ID ou empresa")
    .fill("sem-resultado-ocean-visual");
  await page
    .getByText("Nenhum cliente encontrado com os filtros atuais.")
    .waitFor();
  await page.screenshot({
    path: output + "/clientes-sem-resultados.png",
    fullPage: true,
  });
  await page.goto(base + "/app/rascunhos");
  await page
    .getByLabel("Buscar nesta página")
    .fill("sem-resultado-ocean-visual");
  await page.getByText("Nenhum rascunho encontrado nesta página.").waitFor();
  await page.screenshot({
    path: output + "/rascunhos-sem-resultados.png",
    fullPage: true,
  });
  await page.goto(base + "/app/carrinhos?q=sem-resultado-ocean-visual");
  await page
    .getByText("Nenhum carrinho encontrado para os filtros selecionados.")
    .waitFor();
  await page.screenshot({
    path: output + "/carrinhos-sem-resultados.png",
    fullPage: true,
  });
  await page.goto(base + "/app");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page
    .getByRole("navigation", { name: "Menu principal" })
    .getByRole("link", { name: "Carrinhos", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Central de carrinhos", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Abrir menu" })
      .getAttribute("aria-expanded"),
    "false",
  );
  await page.goBack();
  await page.getByRole("heading", { name: "Painel", exact: true }).waitFor();
  await page.goForward();
  await page
    .getByRole("heading", { name: "Central de carrinhos", exact: true })
    .waitFor();
  await page.setViewportSize({ width: 1586, height: 1000 });
  await page.goto(base + "/app/carrinhos?q=Example&status=DRAFT_GENERATED");
  await page.getByLabel("Cliente, empresa ou SKU", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByLabel("Cliente, empresa ou SKU", { exact: true })
      .inputValue(),
    "Example",
  );
  assert.equal(
    await page.locator('select[name="status"]').inputValue(),
    "DRAFT_GENERATED",
  );
  await page.goto(base + "/app/configuracoes");
  await page
    .getByRole("heading", { name: "Configurações", exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Retomar salvamento" }).isDisabled(),
    true,
  );
  await page.setContent(
    `<iframe title="Admin Shopify simulado" src="${base}/app" style="width:1300px;height:950px;border:0"></iframe>`,
  );
  const frame = page.frameLocator("iframe");
  await frame.getByRole("heading", { name: "Painel", exact: true }).waitFor();
  assert.equal(await frame.locator(".oa-sidebar").count(), 1);
  assert.equal(await frame.locator("s-app-nav").count(), 0);
  assert.equal(await frame.locator(".oa-nav-link").count(), 6);
  assert.equal(await frame.locator(".oa-mobile-bar").isVisible(), false);
  await page.screenshot({
    path: output + "/painel-iframe-sem-menu-duplicado.png",
    fullPage: true,
  });
  const result = {
    passed:
      errors.length === 0 &&
      unexpected.length === 0 &&
      audits.every((a) => !a.violations.length),
    snapshot: process.env.OCEAN_PREVIEW_BACKUP || "backups/cart-general-final-20261208/postgres-before.dump",
    snapshotDate: "2026-12-08",
    realSnapshotOnly: true,
    readOnly: true,
    noProductionConnection: true,
    viewports: ["1586x1000", "390x844"],
    sections: sections.map(([file, path]) => ({ file, path })),
    checks: [
      "sixDestinations",
      "activeNavigation",
      "directLinks",
      "backAndForward",
      "mobileMenu",
      "noGlobalOverflow",
      "activitySearchAndEventFilter",
      "customerSearch",
      "draftSearch",
      "cartQueryParameters",
      "emptyResults",
      "previewActionsDisabled",
      "iframeWithoutDuplicateNavigation",
    ],
    errors,
    unexpectedRequests: unexpected,
    accessibility: audits,
  };
  await writeFile(
    output + "/browser-results.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      ...result,
      sections: result.sections.length,
      accessibility: audits.map((a) => ({
        section: a.section,
        violations: a.violations.map((v) => v.id),
      })),
    }),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  assert.ok(
    audits.every((a) => !a.violations.length),
    "Consulte browser-results.json para as correções de acessibilidade",
  );
} finally {
  await browser.close();
  preview?.kill("SIGTERM");
}
