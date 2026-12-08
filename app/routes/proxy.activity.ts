import { randomBytes, createHash } from "node:crypto";
import prisma from "../db.server";
import { cartProxy } from "../cart/proxy.server";
import type {
   LoaderFunctionArgs,
   ActionFunctionArgs,
} from "react-router";
import { authenticate } from "../shopify.server";

function configuredTargetShop(): string {
  return process.env.OCEAN_TARGET_SHOP ||
    (process.env.NODE_ENV === "development" ? "ocean-activity-dev.myshopify.com" : "");
}

export async function loader({ request }: LoaderFunctionArgs) {
  const targetShop = configuredTargetShop();
  if (!targetShop) {
    return Response.json({ error: "Target shop not configured" }, { status: 503 });
  }
  const { session } = await authenticate.public.appProxy(request);
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop");
  if (shop !== targetShop || (session && session.shop !== targetShop)) {
    return Response.json({ error: "Shop not allowed" }, { status: 403 });
  }
  const customerId = url.searchParams.get("logged_in_customer_id");

  return Response.json({
    success: true,
    app: "Ocean Activity",
    shop,
    authenticatedCustomer: Boolean(customerId && /^\d{1,20}$/.test(customerId)),
    message: "App Proxy funcionando",
  });
}


export async function action({ request }: ActionFunctionArgs) {
  if (new URL(request.url).searchParams.get("resource") === "cart") return cartProxy(request);
  const headers = {
    "Cache-Control": "no-store",
  };

  const reply = (data: object, status: number) =>
    Response.json(data, { status, headers });

  const targetShop = configuredTargetShop();
  const isDev = process.env.NODE_ENV === "development";
  const enabled = process.env.OCEAN_PROXY_ENABLED === "true" ||
    (isDev && process.env.OCEAN_PROXY_ENABLED !== "false");
  if (!targetShop || !enabled) {
    return reply({ error: "Identity proxy not configured" }, 503);
  }

  if (request.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  // Verifica a assinatura enviada pela Shopify.
  const { session } =
    await authenticate.public.appProxy(request);

  if (!session) {
    return reply({ error: "Shop not authenticated" }, 401);
  }

  const url = new URL(request.url);
  const customerId =
    url.searchParams.get("logged_in_customer_id");

  const shop = url.searchParams.get("shop");
  const timestamp = Number(
    url.searchParams.get("timestamp")
  );

  if (
    shop !== session.shop ||
    shop !== targetShop ||
    !customerId ||
    !/^\d{1,20}$/.test(customerId)
  ) {
    return reply({ error: "Invalid identity" }, 401);
  }

  // Limita o reaproveitamento de requisições antigas.
  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(Date.now() / 1000 - timestamp) > 300
  ) {
    return reply({ error: "Expired request" }, 401);
  }

  // Limite inicial para testes.
  const recent = await prisma.customerIdentityGrant.count({
    where: {
      shop: session.shop,
      customerId,
      createdAt: {
        gte: new Date(Date.now() - 60000),
      },
    },
  });

  if (recent >= 10) {
    return reply({ error: "Too many requests" }, 429);
  }

  // Credencial aleatória de 256 bits.
  const grant = randomBytes(32).toString("base64url");

  const tokenHash = createHash("sha256")
    .update(grant)
    .digest("hex");

  const expiresAt = new Date(Date.now() + 120000);

  await prisma.customerIdentityGrant.create({
    data: {
      shop: session.shop,
      customerId,
      tokenHash,
      expiresAt,
    },
  });

  
  await prisma.activityEvent.create({
   data: {
    eventId: `proxy-${randomBytes(16).toString("hex")}`,
    shop: session.shop,
    customerId,
    customerIdVerified: true,
    clientId: null,
    eventName: "authenticated_proxy_request",
    pageUrl: "/apps/ocean-activity",
    occurredAt: new Date(),
  },
});


  return reply(
    {
      success: true,
      grant,
      expiresAt: expiresAt.toISOString(),
      identityLinkedToEvents: false,
    },
    200
  );
}

