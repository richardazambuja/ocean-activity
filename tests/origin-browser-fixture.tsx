import { useState } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { CartDashboard } from "../app/cart/CartDashboard";
import type { cartReport } from "../app/cart/report.server";
import type { CartLine } from "../app/cart/domain";
const now = new Date("2026-12-04T13:00:00Z");
const items: CartLine[] = [
  {
    variantId: "101",
    quantity: 2,
    properties: {},
    sellingPlan: null,
    title: "Produto nacional Brasil",
    sku: "  inSt-101  ",
    price: 1250,
    origin: "BRAZIL",
  },
  {
    variantId: "102",
    quantity: 3,
    properties: {},
    sellingPlan: null,
    title: "Produto importado China",
    sku: "  br-102  ",
    price: 2000,
    origin: "CHINA",
  },
  {
    variantId: "103",
    quantity: 1,
    properties: {},
    sellingPlan: null,
    title: "Produto INST sem SKU",
    sku: "  ",
    price: 500,
    origin: "BRAZIL",
  },
];
const report: Awaited<ReturnType<typeof cartReport>> = {
  retentionDays: 7,
  page: 1,
  pages: 1,
  total: 1,
  metrics: { active: 1, inactive: 0, potential: 9000 },
  rows: [
    {
      id: "fixture-1",
      draft: null,
      draftPending: false,
      draftPendingVersion: null,
      generation: "fixture",
      version: 3,
      customerId: "1001",
      customerName: "Compradora Fictícia",
      companyId: "10",
      companyLocationId: "20",
      companyLocationName: "Matriz Fictícia",
      companyName: "Empresa Fictícia",
      companyLinkStatus: "VERIFIED",
      models: 3,
      pieces: 6,
      brazilTotal: 6000,
      chinaTotal: 2500,
      total: 9000,
      currency: "BRL",
      updatedAt: now,
      expiresAt: new Date(+now + 7 * 86400000),
      status: "ACTIVE",
      displayStatus: "ACTIVE",
    },
  ],
};
Object.assign(window, {
  originFixture: () => JSON.stringify({ items, report }),
});
function Preview() {
  const [cartId, setCartId] = useState("fixture-1");
  return (
    <>
      <p style={{ padding: 8, background: "#e9f1fa", fontFamily: "Arial" }}>
        PRÉVIA LOCAL · DADOS FICTÍCIOS
      </p>
      <button
        onClick={() =>
          setCartId(cartId === "fixture-1" ? "fixture-2" : "fixture-1")
        }
      >
        Trocar carrinho de teste
      </button>
      <CartDashboard
        report={report}
        enabled
        selected={{
          id: cartId,
          customerId: "1001",
          customerName: "Compradora Fictícia",
          companyId: "10",
          companyLocationId: "20",
          companyLocationName: "Matriz Fictícia",
          companyName: "Empresa Fictícia",
          companyLinkStatus: "VERIFIED",
          version: 3,
          status: "ACTIVE",
          items: cartId === "fixture-1" ? items : [items[1]],
        }}
      />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <RouterProvider
    router={createBrowserRouter([{ path: "*", element: <Preview /> }])}
  />,
);
