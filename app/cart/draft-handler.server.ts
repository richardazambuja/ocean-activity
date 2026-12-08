import { CartError } from "./domain";
import { readLimitedBody } from "./handler.server";
import type { VerifiedAdmin } from "./draft-auth.server";
import type { DraftAdmin } from "./draft-commerce.server";
import type { CartDraftService } from "./draft-service.server";
export function createDraftAction(deps: {
  authenticateAdmin: (request: Request) => Promise<VerifiedAdmin>;
  onlineAdmin: (
    request: Request,
    verified: VerifiedAdmin,
  ) => Promise<{ actorId: string; admin: DraftAdmin }>;
  service: CartDraftService;
}) {
  return async function action({ request }: { request: Request }) {
    const headers = { "Cache-Control": "no-store, private" };
    try {
      if (request.method !== "POST")
        throw new CartError(405, "Método não permitido");
      const verified = await deps.authenticateAdmin(request);
      const origin = request.headers.get("Origin");
      if (
        origin &&
        origin !== new URL(request.url).origin &&
        origin !== new URL(process.env.SHOPIFY_APP_URL || request.url).origin
      )
        throw new CartError(403, "Origem da ação administrativa inválida");
      const { actorId, admin } = await deps.onlineAdmin(request, verified);
      if (
        !request.headers
          .get("Content-Type")
          ?.startsWith("application/x-www-form-urlencoded")
      )
        throw new CartError(415, "Formulário administrativo necessário");
      const body = new URLSearchParams(await readLimitedBody(request, 16384));
      for (const key of [
        "intent",
        "cartId",
        "cartVersion",
        "previewKey",
        "acknowledged",
      ])
        if (body.getAll(key).length > 1)
          throw new CartError(400, "Campos duplicados");
      const id = body.get("cartId") ?? "",
        version = Number(body.get("cartVersion"));
      if (
        !/^[\w-]{1,100}$/.test(id) ||
        !Number.isSafeInteger(version) ||
        version < 1
      )
        throw new CartError(400, "Carrinho ou versão inválidos");
      const service = deps.service;
      let result;
      if (body.get("intent") === "preview")
        result = await service.preview(
          verified.session.shop,
          id,
          version,
          actorId,
          admin,
        );
      else if (body.get("intent") === "create")
        result = await service.create(
          verified.session.shop,
          id,
          version,
          actorId,
          body.get("previewKey") ?? "",
          body.get("acknowledged") === "true",
          admin,
        );
      else if (body.get("intent") === "reconcile")
        result = await service.reconcile(
          verified.session.shop,
          id,
          version,
          admin,
        );
      else throw new CartError(400, "Ação inválida");
      return Response.json(result, { headers });
    } catch (error) {
      if (error instanceof Response) throw error;
      if (error instanceof CartError)
        return Response.json(
          { kind: "error", message: error.message },
          { status: error.status, headers },
        );
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        ["P2002", "P2034", "P2028"].includes(String(error.code))
      )
        return Response.json(
          {
            kind: "error",
            message:
              "Operação concorrente. Atualize a validação e consulte a referência antes de criar novamente.",
          },
          { status: 409, headers },
        );
      // Do not log Shopify credentials, tokens, billing addresses or raw API bodies.
      console.error("[Ocean Cart Draft] Falha na operação administrativa");
      return Response.json(
        {
          kind: "error",
          message:
            "Não foi possível concluir a operação. Consulte o resultado antes de repetir a criação.",
        },
        { status: 503, headers },
      );
    }
  };
}
