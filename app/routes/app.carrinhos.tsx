import { useLoaderData } from "react-router";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  ShouldRevalidateFunction,
} from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { CartDashboard } from "../cart/CartDashboard";
import { cartReport, displayStatus } from "../cart/report.server";
import { CartError, type CartLine } from "../cart/domain";
import { cartDraftSummaries } from "../cart/draft-summary.server";
import { CartControls } from "../cart/control.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  try {
    const report = await cartReport(prisma, session.shop, params);
    const id = params.get("cart");
    const cart = id
      ? await prisma.persistentCart.findFirst({
          where: { id, shop: session.shop, expiresAt: { gt: new Date() } },
        })
      : null;
    if (id && !cart)
      throw new Response("Carrinho não encontrado", { status: 404 });
    const summary = cart
      ? (await cartDraftSummaries(prisma, session.shop, [cart])).get(cart.id)
      : null;
    const selected = cart
      ? {
          id: cart.id,
          customerName: cart.customerName,
          companyName: cart.companyName,
          companyId: cart.companyId,
          companyLocationId: cart.companyLocationId,
          companyLocationName: cart.companyLocationName,
          companyLinkStatus: cart.companyLinkStatus,
          customerId: cart.customerId,
          version: cart.version,
          status: summary?.draft ? "DRAFT_GENERATED" : displayStatus(cart),
          draft: summary?.draft ?? null,
          draftPending: summary?.pending ?? false,
          draftPendingVersion: summary?.pendingVersion ?? null,
          draftFeatureEnabled: process.env.OCEAN_CART_DRAFT_ENABLED === "true",
          draftScopeGranted: !!session.scope
            ?.split(",")
            .includes("write_draft_orders"),
          items:
            cart.expiresAt > new Date()
              ? (JSON.parse(cart.itemsJson) as CartLine[])
              : [],
        }
      : null;
    const environmentEnabled = process.env.OCEAN_CART_ENABLED === "true";
    const enabled =
      environmentEnabled &&
      (await new CartControls(prisma).enabled(session.shop));
    const storage = await prisma.cartControl.findUnique({
      where: { shop: session.shop },
    });
    return {
      report,
      selected,
      query: params.toString(),
      enabled,
      control: {
        enabled,
        environmentEnabled,
        storageBytes: storage?.storageBytes?.toString() ?? null,
        storageAlert: storage?.storageAlert ?? false,
        storageBlocked: storage?.storageBlocked ?? false,
        audience:
          process.env.OCEAN_CART_AUDIENCE === "b2b"
            ? "Compradores B2B autenticados"
            : "Piloto restrito",
      },
    };
  } catch (error) {
    if (error instanceof CartError)
      throw new Response(error.message, { status: error.status });
    throw error;
  }
}
export async function action({ request }: ActionFunctionArgs) {
  const { session, redirect } = await authenticate.admin(request);
  const intent = (await request.formData()).get("intent");
  if (intent !== "pause" && intent !== "resume")
    throw new Response("Ação inválida", { status: 400 });
  if (intent === "resume" && process.env.OCEAN_CART_ENABLED !== "true")
    throw new Response("A persistência está desligada no backend", {
      status: 409,
    });
  await new CartControls(prisma).setEnabled(session.shop, intent === "resume");
  return redirect("/app/carrinhos" + new URL(request.url).search);
}
export default function Carts() {
  return <CartDashboard {...useLoaderData<typeof loader>()} />;
}

export const shouldRevalidate: ShouldRevalidateFunction = ({
  formAction,
  actionResult,
  defaultShouldRevalidate,
}) => {
  if (
    formAction?.includes("/app/carrinhos/rascunho") &&
    actionResult?.kind &&
    ["preview", "pending"].includes(actionResult.kind)
  )
    return false;
  return defaultShouldRevalidate;
};
