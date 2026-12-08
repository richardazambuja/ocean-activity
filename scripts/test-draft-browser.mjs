import process from "node:process";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
if (!process.env.OCEAN_TEST_PLAYWRIGHT)
  throw new Error(
    "Informe a instalação local existente do Playwright em OCEAN_TEST_PLAYWRIGHT",
  );
const { chromium } = await import(
  pathToFileURL(process.env.OCEAN_TEST_PLAYWRIGHT).href
);
const fixture = JSON.parse(
  await readFile("tests/fixtures/draft-preview.json", "utf8"),
);
const bundle = await build({
  entryPoints: ["tests/draft-browser-fixture.tsx"],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const output = "docs/cart-persistence/evidence";
await mkdir(output, { recursive: true });
const state = { draft: null, version: 1, quantity: 2, creates: 0 };
const actions = [];
const server = createServer(async (req, res) => {
  if (req.url === "/fixture.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(bundle.outputFiles[0].text);
    return;
  }
  if (req.url === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.url === "/api/state") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ...state,
        draft: state.draft
          ? {
              ...state.draft,
              hasChanges: state.version !== state.draft.cartVersion,
            }
          : null,
      }),
    );
    return;
  }
  if (req.url === "/api/edit") {
    state.version = 2;
    state.quantity = 7;
    res.end("{}");
    return;
  }
  if (req.url === "/api/draft") {
    let text = "";
    for await (const chunk of req) text += chunk;
    const fields = Object.fromEntries(new URLSearchParams(text));
    actions.push(fields);
    assert.equal(fields.cartId, "draft-fixture");
    assert.equal(fields.items, undefined);
    assert.equal(fields.origin, undefined);
    res.setHeader("Content-Type", "application/json");
    if (fields.intent === "preview") {
      res.end(
        JSON.stringify({
          kind: "preview",
          preview: fixture,
          previewKey: "test-preview-key",
        }),
      );
      return;
    }
    if (fields.intent === "create") {
      assert.equal(fields.previewKey, "test-preview-key");
      assert.equal(fields.acknowledged, "true");
      if (!state.draft) {
        state.creates++;
        state.draft = {
          id: "gid://shopify/DraftOrder/5001",
          name: "#D5001",
          url: "https://admin.shopify.com/store/fixture/draft_orders/5001",
          cartVersion: 1,
          hasChanges: false,
          message: "Revisão comercial pendente",
        };
      }
      res.end(
        JSON.stringify({
          kind: "success",
          draft: state.draft,
          message:
            "Rascunho gerado. Nenhuma cobrança, notificação ou reserva solicitada.",
        }),
      );
      return;
    }
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rascunho local</title><body style="margin:0;background:#f7f7f8"><div id="root"></div><script src="/fixture.js"></script></body></html>',
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1500, height: 1100 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = `http://127.0.0.1:${server.address().port}`;
  await page.goto(base + "/app/carrinhos");
  const generate = page.getByRole("button", {
    name: "GERAR PEDIDO DE RASCUNHO",
    exact: true,
  });
  await generate.waitFor();
  const origin = page.getByRole("combobox", {
    name: "Filtrar produtos por origem",
  });
  await origin.selectOption("CHINA");
  assert.equal(
    await page
      .getByRole("table", { name: "Produtos do carrinho" })
      .locator("tbody tr")
      .count(),
    1,
  );
  assert.equal(actions.length, 0);
  await generate.click();
  const confirm = page.getByRole("dialog", {
    name: "Confirmar pedido de rascunho",
  });
  await confirm.waitFor();
  assert.match(await confirm.innerText(), /2 modelos \/ 5 unidades/);
  assert.equal(
    await confirm.getByText("Produto Brasil · BR101", { exact: true }).count(),
    1,
  );
  assert.equal(
    await confirm
      .getByText("Produto China · inst102", { exact: false })
      .count(),
    1,
  );
  assert.match(await confirm.innerText(), /R\$\s*119,00/);
  assert.match(await confirm.innerText(), /B2B vigente R\$ 23.00/);
  const create = confirm.getByRole("button", {
    name: "CONFIRMAR CRIAÇÃO DO RASCUNHO",
  });
  assert.equal(await create.isDisabled(), true);
  assert.equal(state.creates, 0);
  await page.screenshot({
    path: output + "/rascunho-confirmacao.png",
    fullPage: true,
  });
  await confirm.getByRole("button", { name: "Cancelar", exact: true }).click();
  assert.equal(await confirm.count(), 0);
  assert.equal(state.creates, 0);
  await generate.click();
  await confirm.waitFor();
  await confirm.getByRole("checkbox").check();
  await create.click();
  await page
    .getByRole("link", { name: "ABRIR RASCUNHO", exact: true })
    .waitFor();
  assert.equal(state.creates, 1);
  assert.equal(await generate.count(), 0);
  assert.equal(
    await page
      .getByRole("link", { name: "ABRIR RASCUNHO" })
      .getAttribute("href"),
    "https://admin.shopify.com/store/fixture/draft_orders/5001",
  );
  assert.equal(
    await page
      .getByLabel("Lista de carrinhos")
      .getByText("RASCUNHO GERADO", { exact: true })
      .count(),
    1,
  );
  await page.screenshot({
    path: output + "/rascunho-gerado.png",
    fullPage: true,
  });
  await page.request.post(base + "/api/edit");
  await page.reload();
  await page.getByText(/Existem alterações posteriores à geração/).waitFor();
  assert.equal(await generate.isEnabled(), true);
  assert.equal(state.creates, 1);
  await page.screenshot({
    path: output + "/rascunho-alteracoes-posteriores.png",
    fullPage: true,
  });
  await page.goto(base + "/app/carrinhos?noScope=1");
  await generate.waitFor();
  assert.equal(await generate.isDisabled(), true);
  assert.equal(state.creates, 1);
  assert.deepEqual(errors, []);
  const result = {
    passed: true,
    fictitiousLocalOnly: true,
    fullCartDespiteChinaFilter: true,
    companyBuyerQuantityAndTotalConfirmed: true,
    priceDivergenceShown: true,
    explicitConfirmationRequired: true,
    cancelDoesNotCreate: true,
    oneDraftCreatedInFixture: true,
    nativeAdminLink: true,
    draftStatusNotSale: true,
    laterChangesFlagged: true,
    missingScopeDisablesAction: true,
    consoleErrors: errors,
    actions: actions.map((x) => x.intent),
    screenshots: [
      "rascunho-confirmacao.png",
      "rascunho-gerado.png",
      "rascunho-alteracoes-posteriores.png",
    ],
  };
  await writeFile(
    output + "/rascunho-browser.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result));
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
