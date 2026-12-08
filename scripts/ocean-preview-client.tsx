import { createRoot } from "react-dom/client";
import { createBrowserRouter, Outlet, RouterProvider } from "react-router";
import Dashboard from "../app/routes/app._index";
import Activities from "../app/routes/app.atividades";
import Carts from "../app/routes/app.carrinhos";
import Customers from "../app/routes/app.clientes";
import Products from "../app/routes/app.clientes_.$customerId_.produtos";
import Customer from "../app/routes/app.clientes_.$customerId";
import Drafts from "../app/routes/app.rascunhos";
import Settings from "../app/routes/app.configuracoes";
import { OceanShell } from "../app/ui/OceanUI";

const routes = [
  ["/app", Dashboard],
  ["/app/atividades", Activities],
  ["/app/carrinhos", Carts],
  ["/app/clientes", Customers],
  ["/app/clientes/:customerId", Customer],
  ["/app/clientes/:customerId/produtos", Products],
  ["/app/rascunhos", Drafts],
  ["/app/configuracoes", Settings],
] as const;
function PreviewShell() {
  return (
    <OceanShell>
      <div className="oa-test-banner">
        PRÉVIA LOCAL · SNAPSHOT REAL DE 08/12/2026 · CONSULTA SOMENTE · SHOPIFY
        OFFLINE
      </div>
      <Outlet />
    </OceanShell>
  );
}
const router = createBrowserRouter([
  {
    element: <PreviewShell />,
    children: routes.map(([path, Component]) => ({
      path,
      element: <Component />,
      loader: async ({ request }) => {
        const url = new URL(request.url);
        const response = await fetch(
          `/__data?path=${encodeURIComponent(url.pathname + url.search)}`,
        );
        if (!response.ok)
          throw new Response(await response.text(), {
            status: response.status,
          });
        return response.json();
      },
    })),
  },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
