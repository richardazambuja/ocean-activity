import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { renderToString } from "react-dom/server";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
} from "react-router";
import { CartDashboard } from "../app/cart/CartDashboard";
import type { cartReport } from "../app/cart/report.server";
import type { CartLine } from "../app/cart/domain";

const now = new Date("2026-12-02T14:00:00Z");
const image =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#faf6ef"/><ellipse cx="40" cy="39" rx="18" ry="25" fill="none" stroke="#b59452" stroke-width="5"/><circle cx="40" cy="13" r="4" fill="#d7ba72"/></svg>',
  );
const items: CartLine[] = [
  {
    variantId: "101",
    quantity: 12,
    properties: { Banho: "Ouro 18k" },
    sellingPlan: null,
    title: "Argola clássica",
    variant: "Dourado · M",
    sku: "BR-ARG-001",
    price: 2990,
    origin: "BRAZIL",
    image,
  },
  {
    variantId: "102",
    quantity: 24,
    properties: {},
    sellingPlan: null,
    title: "Brinco gota delicada",
    variant: "Dourado",
    sku: "INST-GOT-024",
    price: 1590,
    origin: "CHINA",
    image,
  },
];
const base = {
  draft: null,
  draftPending: false,
  draftPendingVersion: null,
  generation: "fixture",
  version: 4,
  currency: "BRL",
  expiresAt: new Date(+now + 7 * 86400000),
  recoveredAt: now,
};
const fixture: Awaited<ReturnType<typeof cartReport>> = {
  retentionDays: 7,
  page: 1,
  pages: 1,
  total: 3,
  metrics: {
    active: 18,
    inactive: 7,
    potential: 4872300,
  },
  rows: [
    {
      ...base,
      id: "demo-1",
      customerId: "1001",
      customerName: "Mariana Santos",
      companyId: "10",
      companyLocationId: "20",
      companyLocationName: "Matriz",
      companyLinkStatus: "VERIFIED",
      companyName: "Aurora Acessórios",
      models: 2,
      pieces: 36,
      brazilTotal: 35880,
      chinaTotal: 38160,
      total: 74040,
      updatedAt: now,
      status: "ACTIVE",
      displayStatus: "ACTIVE",
    },
    {
      ...base,
      id: "demo-2",
      customerId: "1002",
      customerName: "Camila Oliveira",
      companyId: "10",
      companyLocationId: "20",
      companyLocationName: "Matriz",
      companyLinkStatus: "VERIFIED",
      companyName: "Bella Semijoias",
      models: 18,
      pieces: 92,
      brazilTotal: 129000,
      chinaTotal: 77400,
      total: 206400,
      updatedAt: new Date(+now - 2 * 86400000),
      status: "ACTIVE",
      displayStatus: "INACTIVE",
    },
    {
      ...base,
      id: "demo-3",
      customerId: "1003",
      customerName: "Juliana Costa",
      companyId: "10",
      companyLocationId: "20",
      companyLocationName: "Matriz",
      companyLinkStatus: "VERIFIED",
      companyName: "JC Boutique",
      models: 9,
      pieces: 48,
      brazilTotal: 57200,
      chinaTotal: 49600,
      total: 106800,
      updatedAt: new Date(+now - 86400000),
      status: "CONVERTED",
      displayStatus: "CONVERTED",
    },
  ],
};
await mkdir("docs/cart-persistence/evidence", { recursive: true });
async function render(url: URL) {
  const report = structuredClone(fixture);
  const q = url.searchParams.get("q")?.toLowerCase();
  if (q)
    report.rows = report.rows.filter((row) =>
      [row.customerName, row.companyName, "BR-ARG-001 INST-GOT-024"]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  const status = url.searchParams.get("status");
  if (status)
    report.rows = report.rows.filter((row) => row.displayStatus === status);
  report.total = report.rows.length;
  const selected = url.searchParams.get("cart")
    ? {
        id: "demo-1",
        customerId: "1001",
        customerName: "Mariana Santos",
        companyId: "10",
        companyLocationId: "20",
        companyLocationName: "Matriz",
        companyLinkStatus: "VERIFIED",
        companyName: "Aurora Acessórios",
        version: 4,
        status: "ACTIVE",
        items,
      }
    : null;
  const routes = [
    {
      path: "*",
      element: (
        <CartDashboard
          report={report}
          enabled={false}
          query={url.searchParams.toString()}
          selected={selected}
        />
      ),
    },
  ];
  const context = await createStaticHandler(routes).query(new Request(url));
  if (context instanceof Response) throw new Error("Unexpected response");
  const body = renderToString(
    <StaticRouterProvider
      router={createStaticRouter(routes, context)}
      context={context}
    />,
  );
  return (
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ocean — prévia local dos carrinhos</title><body style="margin:0;background:#f7f7f8"><div style="padding:8px;text-align:center;font:12px Arial;background:#e9f1fa;color:#365475">PRÉVIA LOCAL · DADOS FICTÍCIOS PARA HOMOLOGAÇÃO VISUAL</div>' +
    body +
    "</body></html>"
  );
}
const { writeFile } = await import("node:fs/promises");
for (const [file, query] of [
  ["carrinhos.html", ""],
  ["carrinho-detalhe.html", "?cart=demo-1"],
])
  await writeFile(
    "docs/cart-persistence/evidence/" + file,
    await render(new URL("http://127.0.0.1:4318/app/carrinhos" + query)),
  );
if (process.argv.includes("--serve")) {
  createServer(async (req, res) => {
    if (req.url === "/favicon.ico") {
      res.writeHead(204);
      return res.end();
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(await render(new URL(req.url || "/", "http://127.0.0.1:4318")));
  }).listen(4318, "127.0.0.1", () =>
    console.log("Local visual preview: http://127.0.0.1:4318/app/carrinhos"),
  );
}
