// Only synthetic data. This file is bundled exclusively by capture-screenshots.mjs.
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Outlet, RouterProvider } from "react-router";
import Dashboard from "../../app/routes/app._index";
import Activities from "../../app/routes/app.atividades";
import Carts from "../../app/routes/app.carrinhos";
import Customers from "../../app/routes/app.clientes";
import Customer from "../../app/routes/app.clientes_.$customerId";
import Drafts from "../../app/routes/app.rascunhos";
import Settings from "../../app/routes/app.configuracoes";
import { OceanShell } from "../../app/ui/OceanUI";

const now = new Date("2026-12-08T12:00:00Z");
const buyers = [
  "Compradora Exemplo A",
  "Comprador Exemplo B",
  "Compradora Exemplo C",
];
const companies = buyers.map((_, i) => ({
  id: String(910001 + i),
  name: `Empresa Demonstração ${String.fromCharCode(65 + i)}`,
}));
const items = [
  {
    variantId: "920001",
    quantity: 20,
    properties: {},
    sellingPlan: null,
    title: "Brinco de demonstração",
    variant: "Dourado",
    sku: "DEMO-BR-01",
    price: 170,
    image: null,
  },
  {
    variantId: "920002",
    quantity: 15,
    properties: {},
    sellingPlan: null,
    title: "Pingente de demonstração",
    variant: "Prateado",
    sku: "INST-DEMO-02",
    price: 785,
    image: null,
  },
];
const activityCounts = [6, 9, 10, 12, 14, 16, 17];
const events = ["page_viewed", "product_viewed", "product_added_to_cart"];
const activities = activityCounts
  .flatMap((count, day) =>
    Array.from({ length: count }, (_, i) => {
      const event = events[i % 3],
        buyer = (day + i) % 3,
        product = items[i % 2];
      return {
        id: `documentation-event-${day}-${i}`,
        verifiedCustomerId: String(900001 + buyer),
        customer: buyers[buyer],
        email: "—",
        event,
        detail:
          event === "page_viewed"
            ? "/collections/demonstracao"
            : "/products/produto-demonstracao",
        productTitle: event === "page_viewed" ? null : product.title,
        productImageUrl: null,
        quantity: event === "product_added_to_cart" ? i + 1 : undefined,
        date: `${String(day + 2).padStart(2, "0")}/12/2026`,
        time: `${String(8 + Math.floor(i / 4)).padStart(2, "0")}:${String((i * 3) % 60).padStart(2, "0")}`,
        value: "-",
      };
    }),
  )
  .reverse();
const linkedDraft = {
  id: "gid://shopify/DraftOrder/990001",
  name: "#DEMO-001",
  url: "https://example.invalid/rascunho/990001",
  cartVersion: 2,
  hasChanges: false,
  message: "",
};
const rows = buyers.map((name, i) => {
  const total = i === 0 ? 15175 : i === 1 ? 6800 : 10200;
  const updatedAt = new Date(+now - (i === 1 ? 30 : 1) * 3600000);
  return {
    id: `documentation-cart-${i + 1}`,
    customerId: String(900001 + i),
    customerName: name,
    companyId: companies[i].id,
    companyName: companies[i].name,
    companyLocationId: String(930001 + i),
    companyLocationName: "Unidade de demonstração",
    companyLinkStatus: "VERIFIED",
    generation: "documentation-only",
    version: i === 2 ? 2 : 1,
    models: i === 0 ? 2 : 1,
    pieces: i === 0 ? 35 : i === 1 ? 40 : 60,
    brazilTotal: i === 0 ? 3400 : total,
    chinaTotal: i === 0 ? 11775 : 0,
    total,
    currency: "BRL",
    updatedAt,
    expiresAt: new Date(+updatedAt + 7 * 86400000),
    status: "ACTIVE",
    displayStatus:
      i === 2 ? "DRAFT_GENERATED" : i === 1 ? "INACTIVE" : "ACTIVE",
    draft: i === 2 ? linkedDraft : null,
    draftPending: false,
    draftPendingVersion: null,
  };
});
const control = {
  enabled: true,
  environmentEnabled: true,
  audience: "Compradores B2B autenticados",
  storageBytes: null,
  storageAlert: false,
  storageBlocked: false,
};
const report = {
  retentionDays: 7,
  page: 1,
  pages: 1,
  total: rows.length,
  rows,
  metrics: {
    active: 2,
    inactive: 1,
    potential: rows.reduce((sum, r) => sum + r.total, 0),
  },
};
const customers = {
  page: 1,
  hasNext: false,
  shopifyCustomerDataAvailable: true,
  customers: buyers.map((name, i) => {
    const id = String(900001 + i),
      subset = activities.filter((a) => a.verifiedCustomerId === id);
    return {
      id,
      name,
      companies: [
        { ...companies[i], id: `gid://shopify/Company/${companies[i].id}` },
      ],
      companiesKnown: true,
      lastSeen: `${subset[0].date}, ${subset[0].time}`,
      visits: subset.filter((a) => a.event === "page_viewed").length,
      productViews: subset.filter((a) => a.event === "product_viewed").length,
      cartEvents: subset.filter((a) => a.event === "product_added_to_cart")
        .length,
      events: subset.length,
    };
  }),
};
function profile(customerId) {
  const i = Math.max(0, Number(customerId) - 900001),
    subset = activities.filter((a) => a.verifiedCustomerId === customerId);
  return {
    customerId,
    customerName: buyers[i],
    companies: [
      {
        ...companies[i],
        id: `gid://shopify/Company/${companies[i].id}`,
        locations: [
          {
            id: "gid://shopify/CompanyLocation/930001",
            name: "Unidade de demonstração",
          },
        ],
      },
    ],
    companyProfilesAvailable: true,
    totalCount: subset.length,
    counts: {
      pages: subset.filter((a) => a.event === "page_viewed").length,
      products: subset.filter((a) => a.event === "product_viewed").length,
      carts: subset.filter((a) => a.event === "product_added_to_cart").length,
    },
    topProducts: items.map((item) => ({
      id: item.variantId,
      title: item.title,
      imageUrl: null,
      interactions: subset.filter((a) => a.productTitle === item.title).length,
      unitsAdded: subset
        .filter((a) => a.productTitle === item.title)
        .reduce((sum, a) => sum + (a.quantity ?? 0), 0),
    })),
    activities: subset.map((a) => ({
      id: a.id,
      event: a.event,
      eventLabel: a.event,
      occurredAt: `${a.date}, ${a.time}`,
      pageUrl: a.detail,
      productTitle: a.productTitle,
      productImageUrl: null,
      quantity: a.quantity ?? null,
    })),
    nextCursor: null,
    hasMore: false,
  };
}
const drafts = {
  page: 1,
  pages: 1,
  count: 1,
  rows: [
    {
      id: "documentation-draft-1",
      cartId: rows[2].id,
      customerId: rows[2].customerId,
      name: linkedDraft.name,
      total: rows[2].total,
      company: rows[2].companyName,
      buyer: rows[2].customerName,
      location: rows[2].companyLocationName,
      cartVersion: 2,
      hasChanges: false,
      createdAt: now.toISOString(),
      expiresAt: rows[2].expiresAt.toISOString(),
      url: linkedDraft.url,
    },
  ],
};
function Shell() {
  return (
    <OceanShell>
      <div className="oa-test-banner">
        DEMONSTRAÇÃO LOCAL · DADOS SINTÉTICOS · SEM CONEXÃO COM A LOJA
      </div>
      <Outlet />
    </OceanShell>
  );
}
const readOnlyAction = () => {
  throw new Response("Demonstração somente para consulta", { status: 405 });
};
const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: "/app", element: <Dashboard />, loader: () => activities },
      {
        path: "/app/atividades",
        element: <Activities />,
        loader: () => activities,
      },
      {
        path: "/app/carrinhos",
        element: <Carts />,
        action: readOnlyAction,
        loader: ({ request }) => {
          const params = new URL(request.url).searchParams;
          return {
            report,
            enabled: true,
            control,
            query: params.toString(),
            selected: params.has("cart")
              ? {
                  ...rows[0],
                  items,
                  draftFeatureEnabled: true,
                  draftScopeGranted: true,
                }
              : null,
          };
        },
      },
      {
        path: "/app/clientes",
        element: <Customers />,
        loader: () => customers,
      },
      {
        path: "/app/clientes/:customerId",
        element: <Customer />,
        loader: ({ params }) => profile(params.customerId),
      },
      { path: "/app/rascunhos", element: <Drafts />, loader: () => drafts },
      {
        path: "/app/configuracoes",
        element: <Settings />,
        loader: () => ({ report, control }),
      },
    ],
  },
]);
createRoot(document.getElementById("root")).render(
  <RouterProvider router={router} />,
);
