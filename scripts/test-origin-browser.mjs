import process from "node:process";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const playwright = process.env.OCEAN_TEST_PLAYWRIGHT;
if (!playwright)
  throw new Error(
    "Informe OCEAN_TEST_PLAYWRIGHT apontando para a instalação local existente do Playwright",
  );
const { chromium } = await import(pathToFileURL(playwright).href);
const output = "docs/cart-persistence/evidence";
await mkdir(output, { recursive: true });
const bundle = await build({
  entryPoints: ["tests/origin-browser-fixture.tsx"],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const server = createServer((request, response) => {
  if (request.url === "/fixture.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(bundle.outputFiles[0].text);
    return;
  }
  if (request.url === "/favicon.ico") {
    response.writeHead(204);
    response.end();
    return;
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.end(
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Teste local ORIGEM</title><body style="margin:0;background:#f7f7f8"><div id="root"></div><script src="/fixture.js"></script></body></html>',
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1100 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/app/carrinhos`);
  const table = page.getByRole("table", { name: "Produtos do carrinho" });
  const filter = page.getByRole("combobox", {
    name: "Filtrar produtos por origem",
  });
  await filter.waitFor();
  const baseline = await page.evaluate(() => window.originFixture());
  assert.equal(await filter.inputValue(), "ALL");
  assert.equal(await table.locator("tbody tr").count(), 3);
  const totalBefore = await page.getByLabel("Lista de carrinhos").innerText();
  assert.equal(
    await table
      .locator("tbody")
      .getByText("China", { exact: true })
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(154, 52, 18)",
  );
  assert.equal(
    await table
      .locator("tbody")
      .getByText("Brasil", { exact: true })
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(22, 101, 52)",
  );
  assert.equal(
    await table
      .locator("tbody")
      .getByText("Origem não identificada", { exact: true })
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(75, 85, 99)",
  );
  await page.screenshot({ path: output + "/origem-todos.png", fullPage: true });
  const network = [];
  page.on("request", (req) => {
    if (req.resourceType() !== "image") network.push(req.url());
  });
  await filter.selectOption("BRAZIL");
  await page
    .getByRole("status")
    .filter({ hasText: "Exibindo 1 de 3" })
    .waitFor();
  assert.equal(await table.locator("tbody tr").count(), 1);
  assert.equal(
    await table.getByText("Produto importado China", { exact: true }).count(),
    1,
  );
  await page.screenshot({
    path: output + "/origem-brasil.png",
    fullPage: true,
  });
  await filter.selectOption("CHINA");
  await table.getByText("Produto nacional Brasil", { exact: true }).waitFor();
  assert.equal(await table.locator("tbody tr").count(), 1);
  await page.screenshot({ path: output + "/origem-china.png", fullPage: true });
  await filter.selectOption("ALL");
  assert.equal(await table.locator("tbody tr").count(), 3);
  assert.equal(
    await table.getByText("Origem não identificada", { exact: true }).count(),
    1,
  );
  assert.equal(
    await page.getByLabel("Lista de carrinhos").innerText(),
    totalBefore,
  );
  assert.equal(await page.evaluate(() => window.originFixture()), baseline);
  await filter.selectOption("CHINA");
  await page.getByRole("button", { name: "Trocar carrinho de teste" }).click();
  await table.getByText("Produto importado China", { exact: true }).waitFor();
  assert.equal(await filter.inputValue(), "ALL");
  await filter.selectOption("CHINA");
  await table
    .getByText("Nenhum produto corresponde à origem selecionada.", {
      exact: true,
    })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await filter.selectOption("ALL");
  await page.screenshot({
    path: output + "/origem-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  const result = {
    passed: true,
    defaultAll: true,
    filterOptions: ["Todos", "Brasil", "China"],
    skuOnly: true,
    mixedCart: true,
    unknownOnlyInAll: true,
    correctColors: true,
    resetsOnCartChange: true,
    emptyFilterState: true,
    originalDataAndTotalsUnchanged: true,
    requestsDuringFiltering: network.length,
    consoleErrors: errors,
    screenshots: [
      "origem-todos.png",
      "origem-brasil.png",
      "origem-china.png",
      "origem-mobile.png",
    ],
  };
  await writeFile(
    output + "/origem-browser.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result));
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
