import { createHash } from "node:crypto";
import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import prisma from "../db.server";

// Apenas verificação de disponibilidade; não expõe eventos.
export async function loader({ request: _request }: LoaderFunctionArgs) {
  return Response.json({
    success: true,
    service: "Ocean Activity",
    endpoint: "/api/activity",
    status: "ready",
  });
}

export async function action({ request }: ActionFunctionArgs) {
  // Instalação independente: bloquear se o alvo/origens não estiverem configurados.
  const isDev = process.env.NODE_ENV === "development";
  const targetShop = process.env.OCEAN_TARGET_SHOP ||
    (isDev ? "ocean-activity-dev.myshopify.com" : "");
  const originsConfigured = process.env.OCEAN_STOREFRONT_ORIGINS;
  const allowedOrigins = new Set(
    (originsConfigured || (isDev && targetShop === "ocean-activity-dev.myshopify.com"
      ? "https://ocean-activity-dev.myshopify.com" : ""))
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  const origin = request.headers.get("Origin");
  const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : null;
  const enabled = process.env.OCEAN_INGESTION_ENABLED === "true" ||
    (isDev && process.env.OCEAN_INGESTION_ENABLED !== "false");
  const headers = {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
  const reply = (body: object, status: number) =>
    Response.json(body, { status, headers });

  // A lista de domínios é configuração da implantação, nunca um valor enviado pelo pixel.
  if (!targetShop || allowedOrigins.size === 0 || !enabled) {
    return reply({ error: "Ingestion not configured" }, 503);
  }
  if (!allowedOrigin) {
    return Response.json({ error: "Origin not allowed" }, { status: 403 });
  }
  if (request.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
    return reply({ error: "Expected JSON" }, 415);
  }
  const raw = await request.text();
  if (raw.length > 4096) {
    return reply({ error: "Payload too large" }, 413);
  }

  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return reply({ error: "Invalid JSON object" }, 400);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return reply({ error: "Invalid JSON" }, 400);
  }

  const {
    eventId,
    eventName,
    timestamp,
    clientId,
    customerId,
    pageUrl,
    productId,
    quantity,
    identityGrant,
  } = payload;

  const accepted = [
    "page_viewed",
    "product_viewed",
    "product_added_to_cart",
  ];

  if (
    typeof eventId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(eventId) ||
    typeof eventName !== "string" ||
    !accepted.includes(eventName) ||
    typeof clientId !== "string" ||
    clientId.length > 128 ||
    typeof timestamp !== "string" ||
    typeof pageUrl !== "string" ||
    pageUrl.length > 2048
  ) {
    return reply({ error: "Invalid event" }, 400);
  }

  const occurredAt = new Date(timestamp);
  if (
    !Number.isFinite(occurredAt.getTime()) ||
    Math.abs(Date.now() - occurredAt.getTime()) > 300000
  ) {
    return reply({ error: "Invalid timestamp" }, 400);
  }

  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return reply({ error: "Invalid URL" }, 400);
  }
  if (
    url.protocol !== "https:" ||
    !allowedOrigins.has(url.origin)
  ) {
    return reply({ error: "Unexpected page URL" }, 400);
  }

  if (
    productId !== undefined &&
    (typeof productId !== "string" || productId.length > 128)
  ) {
    return reply({ error: "Invalid product" }, 400);
  }
  if (
    quantity !== undefined &&
    (!Number.isInteger(quantity) ||
      (quantity as number) < 0 ||
      (quantity as number) > 100000)
  ) {
    return reply({ error: "Invalid quantity" }, 400);
  }
  if (
    customerId !== undefined &&
    (typeof customerId !== "string" || !/^\d{1,20}$/.test(customerId))
  ) {
    return reply({ error: "Invalid customer ID" }, 400);
  }

  // A presença de um customerId no corpo nunca comprova identidade.
  // Apenas um grant emitido a partir de um App Proxy assinado pela Shopify
  // pode vincular este evento a um cliente.
  let verifiedCustomerId: string | null = null;
  if (identityGrant !== undefined) {
    if (
      typeof identityGrant !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(identityGrant)
    ) {
      return reply({ error: "Invalid identity grant" }, 401);
    }

    const tokenHash = createHash("sha256")
      .update(identityGrant)
      .digest("hex");

    const savedGrant = await prisma.customerIdentityGrant.findUnique({
      where: { tokenHash },
      select: {
        shop: true,
        customerId: true,
        expiresAt: true,
        revokedAt: true,
      },
    });

    if (
      !savedGrant ||
      savedGrant.shop !== targetShop ||
      savedGrant.revokedAt !== null ||
      savedGrant.expiresAt.getTime() <= Date.now() ||
      // Segundo fator de coerência, NÃO uma autenticação independente:
      // init.data.customer.id não é assinado no corpo da requisição.
      customerId !== savedGrant.customerId
    ) {
      return reply({ error: "Identity grant rejected" }, 401);
    }

    verifiedCustomerId = savedGrant.customerId;
  }

  try {
    // Idempotência: eventos já persistidos não são reatribuídos,
    // mesmo que a mesma eventId seja reenviada com outro grant.
    const savedEvent = await prisma.activityEvent.upsert({
      where: { eventId },
      update: {},
      create: {
        eventId,
        shop: targetShop,
        clientId,
        customerId: verifiedCustomerId,
        customerIdVerified: verifiedCustomerId !== null,
        eventName,
        pageUrl: url.pathname,
        productId: typeof productId === "string" ? productId : null,
        quantity: typeof quantity === "number" ? quantity : null,
        occurredAt,
      },
    });

    return reply(
      {
        success: true,
        persisted: true,
        identityVerified: savedEvent.customerIdVerified,
      },
      202,
    );
  } catch (error) {
    console.error("[Ocean Activity] Database error", error);
    return reply({ error: "Storage failed" }, 500);
  }
}
