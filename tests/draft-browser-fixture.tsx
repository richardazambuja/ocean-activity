import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  useLoaderData,
} from "react-router";
import { CartDashboard } from "../app/cart/CartDashboard";
import type { DraftLink } from "../app/cart/draft-types";
const items = [
  {
    variantId: "101",
    quantity: 2,
    properties: {},
    sellingPlan: null,
    title: "Produto Brasil",
    sku: "BR101",
    price: 2500,
  },
  {
    variantId: "102",
    quantity: 3,
    properties: {},
    sellingPlan: null,
    title: "Produto China",
    sku: " inst102 ",
    price: 2500,
  },
];
function Preview() {
  const state = useLoaderData() as {
    draft: DraftLink | null;
    version: number;
    quantity: number;
    creates: number;
  };
  const currentItems = items.map((x, i) =>
    i === 0 ? { ...x, quantity: state.quantity } : x,
  );
  const now = new Date("2026-12-04T14:00:00Z");
  const row = {
    id: "draft-fixture",
    version: state.version,
    generation: "fixture",
    customerId: "1001",
    customerName: "Compradora Fictícia",
    companyId: "10",
    companyLocationId: "20",
    companyLocationName: "Matriz Fictícia",
    companyName: "Empresa Fictícia",
    companyLinkStatus: "VERIFIED",
    models: 2,
    pieces: state.quantity + 3,
    brazilTotal: state.quantity * 2500,
    chinaTotal: 7500,
    total: (state.quantity + 3) * 2500,
    currency: "BRL",
    updatedAt: now,
    expiresAt: new Date(+now + 7 * 86400000),
    status: "ACTIVE",
    displayStatus: state.draft ? "DRAFT_GENERATED" : "ACTIVE",
    draft: state.draft,
    draftPending: false,
    draftPendingVersion: null,
  };
  return (
    <>
      <p style={{ padding: 10, background: "#e9f1fa", fontFamily: "Arial" }}>
        PRÉVIA LOCAL · RASCUNHOS SIMULADOS · NENHUMA OPERAÇÃO NA LOJA
      </p>
      <CartDashboard
        enabled
        report={{
          retentionDays: 7,
          page: 1,
          pages: 1,
          total: 1,
          metrics: { active: 1, inactive: 0, potential: row.total },
          rows: [row],
        }}
        selected={{
          ...row,
          status: row.displayStatus,
          items: currentItems,
          draftFeatureEnabled: true,
          draftScopeGranted: !new URL(location.href).searchParams.has(
            "noScope",
          ),
          draft: state.draft,
        }}
      />
    </>
  );
}
const router = createBrowserRouter([
  {
    path: "/app/carrinhos",
    element: <Preview />,
    loader: async () => fetch("/api/state").then((r) => r.json()),
    shouldRevalidate: ({ actionResult, defaultShouldRevalidate }) =>
      actionResult?.kind && actionResult.kind !== "success"
        ? false
        : defaultShouldRevalidate,
  },
  {
    path: "/app/carrinhos/rascunho",
    action: async ({ request }) =>
      fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: await request.text(),
      }).then((r) => r.json()),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
