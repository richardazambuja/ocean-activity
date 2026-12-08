import "@shopify/shopify-api/adapters/node";
import {
  shopifyApi,
  ApiVersion,
  RequestedTokenType,
  AuthScopes,
} from "@shopify/shopify-api";
import { CartError } from "./domain";
import type { DraftAdmin } from "./draft-commerce.server";
export type VerifiedAdmin = {
  session: { shop: string; scope?: string };
  sessionToken?: { sub: string };
};
export function requireDraftActor(verified: VerifiedAdmin) {
  if (process.env.OCEAN_CART_DRAFT_ENABLED !== "true")
    throw new CartError(503, "Geração de rascunhos desativada no backend");
  if (verified.session.shop !== process.env.OCEAN_TARGET_SHOP)
    throw new CartError(403, "Loja não autorizada");
  if (!new AuthScopes(verified.session.scope).has("write_draft_orders"))
    throw new CartError(
      403,
      "O aplicativo ainda não possui write_draft_orders. Solicite a ativação antes da homologação.",
    );
  const actor = verified.sessionToken?.sub?.replace(
    /^gid:\/\/shopify\/User\//,
    "",
  );
  if (!actor || !/^\d{1,20}$/.test(actor))
    throw new CartError(
      403,
      "Identidade administrativa individual não confirmada",
    );
  const allowed = (process.env.OCEAN_CART_DRAFT_ADMIN_ALLOWLIST ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (allowed.length && !allowed.includes(actor))
    throw new CartError(403, "Administrador não autorizado a gerar rascunhos");
  return actor;
}
export async function draftOnlineAdmin(
  request: Request,
  verified: VerifiedAdmin,
): Promise<{ actorId: string; admin: DraftAdmin }> {
  const actorId = requireDraftActor(verified);
  const bearer = request.headers.get("Authorization");
  const raw = bearer?.startsWith("Bearer ")
    ? bearer.slice(7)
    : new URL(request.url).searchParams.get("id_token");
  if (!raw)
    throw new CartError(
      401,
      "Atualize o aplicativo para confirmar sua sessão administrativa",
    );
  const url = new URL(process.env.SHOPIFY_APP_URL || request.url);
  const api = shopifyApi({
    apiKey: process.env.SHOPIFY_API_KEY!,
    apiSecretKey: process.env.SHOPIFY_API_SECRET!,
    apiVersion: ApiVersion.July26,
    hostName: url.host,
    isEmbeddedApp: true,
    scopes: process.env.SCOPES?.split(","),
  });
  const { session } = await api.auth.tokenExchange({
    shop: verified.session.shop,
    sessionToken: raw,
    requestedTokenType: RequestedTokenType.OnlineAccessToken,
  });
  assertOnlineDraftAccess(session, actorId);
  const client = new api.clients.Graphql({ session });
  return {
    actorId,
    admin: {
      graphql: async (query, options) => {
        // A create mutation must never be retried automatically after an ambiguous response.
        const result = await client.request(query, {
          variables: options.variables,
          retries: 0,
          signal: AbortSignal.timeout(20000),
        });
        return Response.json(result);
      },
    },
  };
}

export function assertOnlineDraftAccess(
  session: {
    isOnline: boolean;
    onlineAccessInfo?: {
      associated_user: { id: number };
      associated_user_scope: string;
    };
  },
  actorId: string,
) {
  const online = session.onlineAccessInfo;
  if (
    !session.isOnline ||
    String(online?.associated_user.id) !== actorId ||
    !new AuthScopes(online?.associated_user_scope).has("write_draft_orders")
  )
    throw new CartError(
      403,
      "Seu usuário Shopify não tem permissão para gerenciar pedidos de rascunho",
    );
}
