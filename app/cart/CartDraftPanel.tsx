import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import type { DraftActionResult, DraftLink } from "./draft-types";
const money = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n / 100,
  );
export type CartDraftPanelProps = {
  cartId: string;
  version: number;
  status: string;
  featureEnabled: boolean;
  scopeGranted: boolean;
  draft?: DraftLink | null;
  pending?: boolean;
  pendingVersion?: number | null;
};
export function CartDraftPanel({
  cartId,
  version,
  status,
  featureEnabled,
  scopeGranted,
  draft,
  pending,
  pendingVersion,
}: CartDraftPanelProps) {
  const fetcher = useFetcher<DraftActionResult>();
  const [open, setOpen] = useState(false),
    [ack, setAck] = useState(false);
  const busy = fetcher.state !== "idle",
    result = fetcher.data;
  const preview = result?.kind === "preview" ? result : null;
  const linked = result?.kind === "success" ? result.draft : draft;
  const current =
    linked && linked.cartVersion === version && !linked.hasChanges;
  const uncertain = result?.kind === "pending" || pending;
  useEffect(() => {
    if (result?.kind === "success") {
      setOpen(false);
    }
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setAck(false);
  }, [preview?.previewKey]);
  const submit = (intent: string) =>
    fetcher.submit(
      {
        intent,
        cartId,
        cartVersion: String(
          intent === "reconcile" ? (pendingVersion ?? version) : version,
        ),
      },
      { method: "POST", action: "/app/carrinhos/rascunho" },
    );
  if (!["ACTIVE", "INACTIVE", "DRAFT_GENERATED"].includes(status)) return null;
  return (
    <section
      aria-label="Pedido de rascunho"
      className="oa-draft-panel"
      style={{
        margin: "16px 0",
        padding: 14,
        border: "1px solid #d8dfe7",
        borderRadius: 8,
      }}
    >
      {linked && (
        <p>
          <strong>RASCUNHO GERADO: {linked.name}</strong> ·{" "}
          <a href={linked.url} target="_blank" rel="noopener noreferrer">
            ABRIR RASCUNHO
          </a>
          <br />
          <small>ID Shopify: {linked.id}</small>
          {(linked.hasChanges || linked.cartVersion !== version) && (
            <span role="status" style={{ display: "block", color: "#9a3412" }}>
              Existem alterações posteriores à geração do rascunho (versão{" "}
              {linked.cartVersion}). O rascunho anterior não será atualizado
              automaticamente.
            </span>
          )}
        </p>
      )}
      {linked?.message && (
        <p role="alert" style={{ color: "#9a3412" }}>
          {linked.message}
        </p>
      )}
      {!current && (
        <button
          type="button"
          disabled={busy || !featureEnabled || !scopeGranted || !!uncertain}
          onClick={() => {
            setOpen(true);
            setAck(false);
            submit("preview");
          }}
        >
          GERAR PEDIDO DE RASCUNHO
        </button>
      )}
      {uncertain && (
        <button
          type="button"
          disabled={busy || !featureEnabled || !scopeGranted}
          onClick={() => submit("reconcile")}
        >
          VERIFICAR RASCUNHO
        </button>
      )}
      {(!featureEnabled || !scopeGranted) && (
        <p>
          Geração ainda desativada para homologação. Requer ativação do backend
          e permissão write_draft_orders.
        </p>
      )}
      {busy && <p role="status">Validando na Shopify…</p>}
      {result?.kind === "success" && (
        <p role="status" style={{ color: "#166534" }}>
          {result.message}
        </p>
      )}
      {result?.kind === "error" && (
        <p role="alert" style={{ color: "#9a3412" }}>
          {result.message}
        </p>
      )}
      {result?.kind === "pending" && <p role="alert">{result.message}</p>}
      {open && preview && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Confirmar pedido de rascunho"
          style={{
            marginTop: 14,
            padding: 16,
            background: "#f6f6f7",
            borderRadius: 8,
          }}
        >
          <h3>Confirmar pedido de rascunho</h3>
          {preview.message && <p role="alert">{preview.message}</p>}
          <p>
            <strong>Empresa:</strong> {preview.preview.company} ·{" "}
            <strong>Local B2B:</strong> {preview.preview.companyLocation}
            <br />
            <strong>Comprador:</strong> {preview.preview.buyer}
            <br />
            <strong>Produtos:</strong> {preview.preview.models} modelos /{" "}
            {preview.preview.pieces} unidades (todos os produtos do carrinho)
            <br />
            <strong>Valor salvo:</strong> {money(preview.preview.savedTotal)}
            <br />
            <strong>Total calculado pela Shopify:</strong>{" "}
            {money(preview.preview.total)} · Frete pendente de revisão
          </p>
          <p>
            <strong>Faturamento:</strong>{" "}
            {Object.values(preview.preview.billingAddress).join(", ")}
            <br />
            <strong>Entrega:</strong>{" "}
            {Object.values(preview.preview.shippingAddress).join(", ")}
          </p>
          <div className="oa-table-scroll">
            <table style={{ width: "100%", textAlign: "left" }}>
              <thead>
                <tr>
                  <th>Produto / SKU</th>
                  <th>Quantidade</th>
                  <th>Preço salvo</th>
                  <th>Preço B2B vigente</th>
                  <th>Estoque</th>
                </tr>
              </thead>
              <tbody>
                {preview.preview.lines.map((line, index) => (
                  <tr key={index}>
                    <td>
                      {line.title} · {line.sku || "Sem SKU"}
                    </td>
                    <td>{line.quantity}</td>
                    <td>{money(line.savedPrice)}</td>
                    <td>{money(line.currentPrice)}</td>
                    <td>
                      {line.tracked
                        ? (line.inventory ?? "Não confirmado")
                        : "Não controlado"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul>
            {preview.preview.warnings.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={ack}
              onChange={(event) => setAck(event.target.checked)}
            />{" "}
            Confirmei empresa, comprador, todos os produtos, preços, estoque e
            pendências. O rascunho não representa venda concluída e será
            revisado antes da finalização.
          </label>
          <div style={{ marginTop: 12, display: "flex", gap: 12 }}>
            <button
              type="button"
              disabled={busy || !ack}
              onClick={() =>
                fetcher.submit(
                  {
                    intent: "create",
                    cartId,
                    cartVersion: String(version),
                    previewKey: preview.previewKey,
                    acknowledged: "true",
                  },
                  { method: "POST", action: "/app/carrinhos/rascunho" },
                )
              }
            >
              CONFIRMAR CRIAÇÃO DO RASCUNHO
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      <p style={{ fontSize: 13, color: "#616161" }}>
        O filtro Brasil/China é apenas visual. O rascunho inclui o carrinho
        completo. Nenhuma cobrança, notificação, reserva ou movimentação de
        estoque é solicitada. Frete, descontos, pedido mínimo e conclusão são
        revisados na Shopify.
      </p>
    </section>
  );
}
