import process from "node:process";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import ts from "typescript";

// This documentation tool never imports server modules, opens a database,
// restores backups, reads .env, authenticates to Shopify or sends API requests.
if (!process.env.OCEAN_DOCS_PLAYWRIGHT)
  throw new Error(
    "Informe OCEAN_DOCS_PLAYWRIGHT com o módulo index.mjs de uma instalação existente do Playwright.",
  );
const { chromium } = await import(
  pathToFileURL(resolve(process.env.OCEAN_DOCS_PLAYWRIGHT)).href
);
const cache = await mkdtemp(join(tmpdir(), "ocean-docs-capture-"));
const output = "docs/screenshots";
await mkdir(output, { recursive: true });
const bundle = await build({
  entryPoints: ["docs/tooling/interface-fixture.jsx"],
  outfile: join(cache, "fixture.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "documentation-views-only",
      setup(builder) {
        builder.onLoad(
          { filter: /app\/routes\/app[.].*[.]tsx$/ },
          async ({ path }) => {
            const code = await readFile(path, "utf8");
            const result = ts.transpileModule(code, {
              compilerOptions: {
                jsx: ts.JsxEmit.ReactJSX,
                target: ts.ScriptTarget.ES2022,
                module: ts.ModuleKind.ESNext,
              },
              transformers: {
                before: [
                  () => (file) =>
                    ts.factory.updateSourceFile(
                      file,
                      file.statements.filter((node) => {
                        if (
                          ts.isFunctionDeclaration(node) &&
                          ["loader", "action"].includes(node.name?.text)
                        )
                          return false;
                        if (ts.isExportDeclaration(node)) return false;
                        if (
                          ts.isVariableStatement(node) &&
                          node.declarationList.declarations.some((d) =>
                            ["shouldRevalidate", "headers"].includes(
                              d.name.getText(file),
                            ),
                          )
                        )
                          return false;
                        if (
                          ts.isImportDeclaration(node) &&
                          (node.moduleSpecifier.text.includes(".server") ||
                            node.moduleSpecifier.text.endsWith("/domain") ||
                            /\.\/app\.carrinhos$/.test(
                              node.moduleSpecifier.text,
                            ))
                        )
                          return false;
                        return true;
                      }),
                    ),
                ],
              },
            });
            return {
              contents: result.outputText,
              loader: "js",
              resolveDir: resolve("app/routes"),
            };
          },
        );
        builder.onResolve({ filter: /\.server(?:\.[cm]?[jt]sx?)?$/ }, () => {
          throw new Error(
            "Um módulo de servidor não pode entrar na documentação visual.",
          );
        });
      },
    },
  ],
});
assert.equal(bundle.errors.length, 0);
const javascript = await readFile(join(cache, "fixture.js"));
const css = await readFile("app/ui/ocean.css");
const server = createServer((req, res) => {
  if (req.method !== "GET") {
    res.writeHead(405);
    res.end("Demonstração somente para consulta");
    return;
  }
  const path = req.url?.split("?")[0];
  if (path === "/fixture.js") {
    res.setHeader("Content-Type", "text/javascript; charset=utf-8");
    res.end(javascript);
    return;
  }
  if (path === "/ocean.css") {
    res.setHeader("Content-Type", "text/css; charset=utf-8");
    res.end(css);
    return;
  }
  if (path === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ocean Activity — documentação com dados sintéticos</title><link rel="stylesheet" href="/ocean.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>',
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1586, height: 1000 },
    deviceScaleFactor: 1,
  });
  const errors = [],
    external = [],
    mutations = [],
    captures = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (req) => {
    if (req.method() !== "GET") mutations.push(req.url());
  });
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== base) {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  const screens = [
    ["01-painel", "/app", "Painel"],
    ["02-carrinhos", "/app/carrinhos", "Central de carrinhos"],
    [
      "03-detalhes-carrinho",
      "/app/carrinhos?cart=documentation-cart-1",
      "Detalhes do carrinho",
    ],
    ["04-atividades", "/app/atividades", "Monitoramento de atividades"],
    ["05-detalhes-cliente", "/app/clientes/900001", "Compradora Exemplo A"],
    ["06-clientes-monitorados", "/app/clientes", "Clientes monitorados"],
    ["07-rascunhos", "/app/rascunhos", "Rascunhos"],
    ["08-configuracoes", "/app/configuracoes", "Configurações"],
  ];
  for (const [file, path, heading] of screens) {
    await page.setViewportSize({ width: 1586, height: 1000 });
    await page.goto(base + path);
    await page
      .getByRole("heading", { level: 1, name: heading, exact: true })
      .waitFor();
    assert.ok(
      (await page.locator(".oa-test-banner").innerText()).includes(
        "DADOS SINTÉTICOS",
      ),
    );
    assert.equal(await page.locator(".oa-nav-link").count(), 6);
    const content = await page.locator("body").innerText();
    const syntheticIds = new Set([
      "900001",
      "900002",
      "900003",
      "910001",
      "910002",
      "910003",
    ]);
    for (const match of content.matchAll(/Shopify #(\d+)/g))
      assert.ok(
        syntheticIds.has(match[1]),
        "Identificador fora das fixtures sintéticas",
      );
    await page.screenshot({ path: `${output}/${file}.png`, fullPage: true });
    captures.push({
      file: `${file}.png`,
      path,
      viewport: "1586x1000",
      sha256: createHash("sha256")
        .update(await readFile(`${output}/${file}.png`))
        .digest("hex"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
      file,
    );
    await page.screenshot({
      path: `${output}/${file}-mobile.png`,
      fullPage: true,
    });
    captures.push({
      file: `${file}-mobile.png`,
      path,
      viewport: "390x844",
      sha256: createHash("sha256")
        .update(await readFile(`${output}/${file}-mobile.png`))
        .digest("hex"),
    });
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  assert.deepEqual(mutations, []);
  await writeFile(
    `${output}/manifest.json`,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source:
          "Componentes reais em app/, com loaders substituídos somente no bundle local de documentação",
        fixture: "docs/tooling/interface-fixture.jsx",
        data: "100% sintéticos; não derivados de registros de clientes",
        databaseAccess: false,
        productionAccess: false,
        externalRequests: external.length,
        mutationRequests: mutations.length,
        browserErrors: errors,
        captures,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({
      screenshots: captures.length,
      databaseAccess: false,
      productionAccess: false,
      externalRequests: external.length,
      browserErrors: errors,
    }),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
