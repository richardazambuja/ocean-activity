import {
  CartError,
  contentHash,
  normalizeLines,
  verifyProxyIdentity,
  type CartLine,
} from "./domain";
import { requireCartCustomer } from "./rollout.server";
import { enrichLines, requireB2BContext } from "./shopify-data.server";
import { CartStore, publicCart } from "./store.server";
import { CartControls } from "./control.server";

export function createCartProxy(deps: {
  authenticateProxy: (request: Request) => Promise<{
    session?: { shop: string; scope?: string };
    admin?: Parameters<typeof enrichLines>[0];
  }>;
  store: CartStore;
  controls: CartControls;
}) {
  return async function cartProxy(request: Request) {
    const headers = {
      "Cache-Control": "no-store, private",
      "Content-Type": "application/json",
    };
    try {
      if (process.env.OCEAN_CART_ENABLED !== "true")
        throw new CartError(503, "Persistência desativada");
      if (request.method !== "POST")
        throw new CartError(405, "Método não permitido");
      const { session, admin } = await deps.authenticateProxy(request);
      const { shop, customerId } = verifyProxyIdentity(
        new URL(request.url),
        session?.shop,
        process.env.OCEAN_TARGET_SHOP,
      );
      if (!admin) throw new CartError(401, "Loja não autenticada");
      requireCartCustomer(customerId);
      if (!(await deps.controls.enabled(shop)))
        throw new CartError(503, "Salvamento desativado pela equipe da loja");
      if (
        !(request.headers.get("Content-Type") || "")
          .toLowerCase()
          .startsWith("application/json")
      )
        throw new CartError(415, "JSON necessário");
      const text = await readLimitedBody(request, 512 * 1024);
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        throw new CartError(400, "JSON inválido");
      }
      if (!body || typeof body !== "object")
        throw new CartError(400, "Requisição inválida");
      if (
        !["read", "write"].includes(body.operation) ||
        (body.mode && body.mode !== "save")
      )
        throw new CartError(400, "Operação inválida");
      const context = await requireB2BContext(
        admin,
        customerId,
        body.companyId,
        body.companyLocationId,
      );
      const owner = {
        shop,
        customerId,
        companyId: context.companyId,
        companyLocationId: context.companyLocationId,
      };
      const previous = await deps.store.read(owner);
      if (body.operation === "read")
        return Response.json(
          { ...publicCart(previous), ...owner },
          { headers },
        );
      const lines = normalizeLines(body.items);
      const enriched =
        previous && contentHash(lines) === previous.contentHash
          ? (JSON.parse(previous.itemsJson) as CartLine[])
          : await enrichLines(admin, lines);
      const result = await deps.store.write({
        ...owner,
        ...context,
        baseVersion: body.baseVersion,
        mutationId: body.mutationId,
        currency: body.currency,
        lines: enriched,
      });
      return Response.json({ ...result, ...owner }, { headers });
    } catch (error) {
      if (error instanceof Response) throw error;
      if (error instanceof CartError)
        return Response.json(
          { error: error.message },
          { status: error.status, headers },
        );
      console.error("[Ocean Cart] Falha na persistência");
      return Response.json(
        { error: "Persistência temporariamente indisponível" },
        { status: 503, headers },
      );
    }
  };
}
export async function readLimitedBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new CartError(400, "Corpo ausente");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new CartError(413, "Carrinho muito grande");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
