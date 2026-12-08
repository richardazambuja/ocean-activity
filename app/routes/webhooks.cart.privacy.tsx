import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
const PRIVACY_REQUEST_RETENTION_MS = 90 * 86400000;
import { CartStore } from "../cart/store.server";

export async function action({ request }: ActionFunctionArgs) {
  const { shop, topic, payload } = await authenticate.webhook(request);
  const store = new CartStore(prisma);
  if (topic === "SHOP_REDACT") await store.redact(shop);
  else if (topic === "CUSTOMERS_REDACT") {
    if (!payload.customer?.id) return new Response(null, { status: 400 });
    await store.redact(shop, String(payload.customer.id));
  } else if (topic === "CUSTOMERS_DATA_REQUEST") {
    const customerId = String(payload.customer?.id ?? "");
    const requestId = String(payload.data_request?.id ?? "");
    if (!/^\d{1,20}$/.test(customerId) || !requestId)
      return new Response(null, { status: 400 });
    await prisma.cartPrivacyRequest.upsert({
      where: { shop_requestId: { shop, requestId } },
      create: {
        shop,
        requestId,
        customerId,
        expiresAt: new Date(Date.now() + PRIVACY_REQUEST_RETENTION_MS),
      },
      update: {},
    });
  } else return new Response(null, { status: 400 });
  return new Response();
}
