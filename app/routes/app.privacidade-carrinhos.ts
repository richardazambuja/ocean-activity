import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const id = new URL(request.url).searchParams.get("request");
  if (!id) {
    const pending = await prisma.cartPrivacyRequest.findMany({
      where: { shop: session.shop, status: "PENDING" },
      take: 100,
      orderBy: { createdAt: "asc" },
    });
    return Response.json(
      {
        requests: pending,
        instruction:
          "GET ?request=ID exporta os dados. Entregue pelo processo LGPD existente; POST request=ID marca a entrega.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const entry = await prisma.cartPrivacyRequest.findFirst({
    where: { id, shop: session.shop },
  });
  if (!entry) throw new Response("Solicitação não encontrada", { status: 404 });
  const where = { shop: session.shop, customerId: entry.customerId };
  const [cart, lifecycle, drafts, orders] = await Promise.all([
    prisma.persistentCart.findFirst({
      where: { ...where, expiresAt: { gt: new Date() } },
      select: {
        customerId: true,
        customerName: true,
        companyName: true,
        itemsJson: true,
        currency: true,
        status: true,
        updatedAt: true,
        expiresAt: true,
      },
    }),
    prisma.cartLifecycle.findMany({
      where,
      select: {
        createdAt: true,
        recoveredAt: true,
        convertedAt: true,
        expiresAt: true,
      },
    }),
    prisma.cartDraftAttempt.findMany({
      where,
      select: {
        cartId: true,
        cartVersion: true,
        draftId: true,
        draftName: true,
        stage: true,
        createdAt: true,
        expiresAt: true,
      },
    }),
    prisma.cartOrderReceipt.findMany({
      where,
      select: { orderId: true, closed: true, createdAt: true },
    }),
  ]);
  return Response.json(
    {
      requestId: entry.requestId,
      customerId: entry.customerId,
      cart: cart
        ? { ...cart, items: JSON.parse(cart.itemsJson), itemsJson: undefined }
        : null,
      lifecycle,
      orders,
      drafts,
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="ocean-cart-data.json"',
      },
    },
  );
}
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const body = await request.formData();
  const id = String(body.get("request") || "");
  const result = await prisma.cartPrivacyRequest.updateMany({
    where: { id, shop: session.shop },
    data: { status: "FULFILLED" },
  });
  if (result.count !== 1)
    throw new Response("Solicitação não encontrada", { status: 404 });
  return Response.json(
    { delivered: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}
