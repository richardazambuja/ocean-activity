import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { loader as activities } from "../app/routes/app._index";
import { loader as carts } from "../app/routes/app.carrinhos";
import { loader as customers } from "../app/routes/app.clientes";
import { loader as products } from "../app/routes/app.clientes_.$customerId_.produtos";
import { loader as customer } from "../app/routes/app.clientes_.$customerId";
import { loader as drafts } from "../app/routes/app.rascunhos";

globalThis.oceanRegressionDb = new PrismaClient({
  datasourceUrl: process.env.OCEAN_PREVIEW_DB,
});
const port = Number(process.env.OCEAN_PREVIEW_PORT || 4319);
const server = createServer(async (req, res) => {
  // The preview is deliberately read only, even when a page contains a real Form.
  if (req.method !== "GET") {
    res.writeHead(405);
    res.end("Prévia local somente para consulta");
    return;
  }
  const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  if (url.pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (url.pathname === "/preview.js" || url.pathname === "/ocean.css") {
    const isCss = url.pathname.endsWith(".css");
    res.setHeader("Content-Type", isCss ? "text/css" : "text/javascript");
    res.end(
      await readFile(
        isCss
          ? "app/ui/ocean.css"
          : "node_modules/.cache/ocean-visual/client.js",
      ),
    );
    return;
  }
  if (url.pathname === "/__data") {
    try {
      const target = new URL(
        url.searchParams.get("path") || "/app",
        url.origin,
      );
      const path = target.pathname;
      const fn =
        path === "/app" || path === "/app/atividades"
          ? activities
          : path === "/app/carrinhos" || path === "/app/configuracoes"
            ? carts
            : path === "/app/rascunhos"
              ? drafts
              : path === "/app/clientes"
                ? customers
                : /^\/app\/clientes\/\d+\/produtos$/.test(path)
                  ? products
                  : /^\/app\/clientes\/\d+$/.test(path)
                    ? customer
                    : null;
      if (!fn) throw new Response("Página não encontrada", { status: 404 });
      const result = await fn({
        request: new Request(target),
        params: { customerId: path.split("/")[3] },
        context: {},
        url: target,
        pattern: path,
      });
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(error instanceof Response ? error.status : 500);
      res.end(
        error instanceof Response
          ? await error.text()
          : "Falha na prévia local",
      );
      if (!(error instanceof Response)) console.error(error);
    }
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: https://cdn.shopify.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'",
  );
  res.end(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ocean Activity — revisão visual local</title><link rel="stylesheet" href="/ocean.css"></head><body><div id="root"></div><script src="/preview.js"></script></body></html>',
  );
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    `Prévia local somente para consulta: http://127.0.0.1:${port}/app`,
  ),
);
async function stop() {
  server.close();
  await globalThis.oceanRegressionDb.$disconnect();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
