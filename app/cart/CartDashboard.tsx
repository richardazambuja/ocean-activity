/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", {"roles": ["region"]}] */
// Named scroll regions are focusable so tables can be scrolled with the keyboard.
import { Fragment } from "react";
import { Form, Link } from "react-router";
import type { cartReport } from "./report.server";
import type { CartLine } from "./domain";
import type { DraftLink } from "./draft-types";
import { CartDraftPanel } from "./CartDraftPanel";
import { CartItemsTable } from "./CartItemsTable";
import {
  CartSavingControl,
  SavingStatus,
  type SavingControl,
} from "./CartSavingControl";
import {
  Card,
  Empty,
  Icon,
  Metrics,
  PageHeader,
  formatDate,
  formatMoney,
} from "../ui/OceanUI";
import { Distribution } from "../ui/Charts";
import { originForSku } from "./origin";

type Report = Awaited<ReturnType<typeof cartReport>>;
export const money = formatMoney;
const labels: Record<string, string> = {
  ACTIVE: "Ativo",
  DRAFT_GENERATED: "RASCUNHO GERADO",
  INACTIVE: "Inativo",
  EMPTY: "Esvaziado",
  CONVERTED: "Convertido",
  EXPIRED: "Expirado",
};
export function CartDashboard({
  report,
  enabled,
  selected,
  query = "",
  control,
}: {
  report: Report;
  enabled: boolean;
  query?: string;
  control?: SavingControl;
  selected: null | {
    id: string;
    customerName: string;
    companyName: string;
    companyId: string;
    companyLocationId: string;
    companyLocationName: string;
    companyLinkStatus: string;
    customerId: string;
    version: number;
    status: string;
    items: CartLine[];
    draft?: DraftLink | null;
    draftPending?: boolean;
    draftPendingVersion?: number | null;
    draftFeatureEnabled?: boolean;
    draftScopeGranted?: boolean;
  };
}) {
  const params = new URLSearchParams(query);
  const pageLink = (page: number) => {
    const next = new URLSearchParams(params);
    next.delete("cart");
    next.set("page", String(page));
    return "?" + next;
  };
  const selectedRow = selected
    ? report.rows.find((row) => row.id === selected.id)
    : null;
  const originTotals = selected
    ? selected.items.reduce(
        (totals, item) => {
          totals[originForSku(item.sku)] += (item.price || 0) * item.quantity;
          return totals;
        },
        { BRAZIL: 0, CHINA: 0, UNKNOWN: 0 },
      )
    : report.rows.reduce(
        (totals, row) => ({
          BRAZIL: totals.BRAZIL + row.brazilTotal,
          CHINA: totals.CHINA + row.chinaTotal,
          UNKNOWN:
            totals.UNKNOWN +
            Math.max(0, row.total - row.brazilTotal - row.chinaTotal),
        }),
        { BRAZIL: 0, CHINA: 0, UNKNOWN: 0 },
      );
  const selectedTotal =
    selected?.items.reduce(
      (sum, item) => sum + (item.price || 0) * item.quantity,
      0,
    ) ?? 0;
  const slices = [
    {
      label: "Brasil",
      value: originTotals.BRAZIL,
      display: money(originTotals.BRAZIL),
      color: "#0861f7",
    },
    {
      label: "China",
      value: originTotals.CHINA,
      display: money(originTotals.CHINA),
      color: "#ffb415",
    },
    ...(originTotals.UNKNOWN > 0
      ? [
          {
            label: "Não identificada",
            value: originTotals.UNKNOWN,
            display: money(originTotals.UNKNOWN),
            color: "#94a3b8",
          },
        ]
      : []),
  ];
  const totalOrigins = slices.reduce((sum, s) => sum + s.value, 0);
  return (
    <main className="oa-page">
      <PageHeader
        title={selected ? "Detalhes do carrinho" : "Central de carrinhos"}
        description={
          selected
            ? "Acompanhe os itens, valores e informações do carrinho."
            : "Persistência e acompanhamento comercial dos clientes."
        }
        back={
          selected
            ? { to: pageLink(report.page), label: "Carrinhos" }
            : undefined
        }
        actions={<SavingStatus enabled={enabled} />}
      />
      {control && (
        <details className="oa-control-disclosure">
          <summary>Controle do salvamento e armazenamento</summary>
          <CartSavingControl control={control} />
        </details>
      )}
      {!enabled && (
        <p role="status" className="oa-notice oa-notice-warning">
          Novos salvamentos estão desativados. Os carrinhos já salvos continuam
          disponíveis para consulta da equipe comercial durante a retenção.
        </p>
      )}
      {selected ? (
        <>
          <section
            className="oa-card oa-detail-summary"
            aria-label="Detalhes do carrinho"
          >
            <Icon name="building" size={27} />
            <div>
              <small>Empresa</small>
              <strong>{selected.companyName || "Empresa a confirmar"}</strong>
              <small>Shopify #{selected.companyId || "—"}</small>
            </div>
            <div>
              <small>Comprador</small>
              <strong>{selected.customerName || selected.customerId}</strong>
              <small>
                {selected.companyLocationName || "Local a confirmar"} · Versão{" "}
                {selected.version}
              </small>
            </div>
            <span
              className={`oa-badge oa-tone-${selected.status === "ACTIVE" ? "green" : "amber"}`}
            >
              {labels[selected.status] || selected.status}
            </span>
            {selectedRow && (
              <div>
                <small>Última movimentação</small>
                <strong>{formatDate(selectedRow.updatedAt)}</strong>
              </div>
            )}
          </section>
          <div className="oa-grid oa-grid-detail">
            <div className="oa-stack">
              <Card>
                <div className="oa-potential">
                  <Icon name="cart" size={35} />
                  <div>
                    <small>Valor estimado do carrinho</small>
                    <strong>{money(selectedTotal)}</strong>
                  </div>
                </div>
                <div className="oa-detail-metrics">
                  <Metrics
                    items={[
                      {
                        label: "Modelos",
                        value: new Set(
                          selected.items.map((item) => item.variantId),
                        ).size,
                        icon: "box",
                      },
                      {
                        label: "Peças",
                        value: selected.items.reduce(
                          (sum, i) => sum + i.quantity,
                          0,
                        ),
                        icon: "cart",
                        tone: "purple",
                      },
                      {
                        label: "Brasil",
                        value: money(originTotals.BRAZIL),
                        icon: "box",
                      },
                      {
                        label: "China",
                        value: money(originTotals.CHINA),
                        icon: "box",
                        tone: "amber",
                      },
                    ]}
                  />
                </div>
                <p className="oa-muted">
                  Valores estimados pelo catálogo Admin, sem frete.
                </p>
              </Card>
              <Card title="Produtos do carrinho" icon="box">
                <CartItemsTable key={selected.id} items={selected.items} />
              </Card>
            </div>
            <div className="oa-stack">
              <Card title="Pedido de rascunho" icon="file">
                <CartDraftPanel
                  key={selected.id + ":" + selected.version}
                  cartId={selected.id}
                  version={selected.version}
                  status={selected.status}
                  featureEnabled={selected.draftFeatureEnabled ?? false}
                  scopeGranted={selected.draftScopeGranted ?? false}
                  draft={selected.draft}
                  pending={selected.draftPending}
                  pendingVersion={selected.draftPendingVersion}
                />
              </Card>
              {selectedRow && (
                <Card title="Vencimento do carrinho" icon="clock">
                  <span className="oa-badge oa-tone-amber">
                    {formatDate(selectedRow.expiresAt)}
                  </span>
                  <p className="oa-note">
                    O carrinho será removido automaticamente após o vencimento.
                  </p>
                </Card>
              )}
              <Card title="Distribuição por origem" icon="pie">
                <Distribution
                  slices={slices}
                  totalLabel={money(selectedTotal)}
                  caption="Total"
                />
              </Card>
            </div>
          </div>
        </>
      ) : (
        <>
          <section aria-label="Indicadores de carrinhos">
            <Metrics
              items={[
                {
                  label: "Carrinhos ativos",
                  value: report.metrics.active,
                  icon: "cart",
                  tone: "green",
                  note: "Na loja · movimentados nas últimas 24 h",
                },
                {
                  label: "Carrinhos inativos",
                  value: report.metrics.inactive,
                  icon: "clock",
                  tone: "purple",
                  note: "Na loja · 24 h sem alteração",
                },
                {
                  label: "Potencial de vendas",
                  value: money(report.metrics.potential),
                  icon: "money",
                  note: "Carrinhos ativos e inativos não vencidos",
                },
              ]}
            />
          </section>
          <div className="oa-grid oa-grid-charts">
            <Card title="Valor por origem" icon="pie">
              <Distribution
                slices={slices}
                totalLabel={money(totalOrigins)}
                caption="Nesta página"
              />
              <p className="oa-muted">
                Subtotais dos carrinhos exibidos nesta página, conforme os
                filtros.
              </p>
            </Card>
            <Card title="Acompanhamento dos carrinhos" icon="clock">
              <dl className="oa-kv">
                <div>
                  <dt>Carrinhos encontrados</dt>
                  <dd>{report.total}</dd>
                </div>
                <div>
                  <dt>Retenção desde a movimentação</dt>
                  <dd>{report.retentionDays} dias</dd>
                </div>
                <div>
                  <dt>Inatividade</dt>
                  <dd>24 horas sem alteração</dd>
                </div>
              </dl>
              <p className="oa-note">
                Inclusões, remoções e alterações de quantidade renovam o prazo.
                Visualizações e logins não renovam a retenção. Carrinhos
                vencidos são excluídos automaticamente.
              </p>
            </Card>
          </div>
        </>
      )}
      <Form
        method="get"
        className="oa-card oa-filters"
        aria-label="Filtros de carrinhos"
      >
        <label className="oa-field oa-field-wide">
          Cliente, empresa ou SKU
          <div className="oa-search">
            <Icon name="search" size={18} />
            <input
              aria-label="Cliente, empresa ou SKU"
              name="q"
              defaultValue={params.get("q") || ""}
              placeholder="Buscar cliente, empresa ou SKU"
            />
          </div>
        </label>
        <label className="oa-field">
          Status
          <select name="status" defaultValue={params.get("status") || ""}>
            <option value="">Todos os status</option>
            {Object.entries(labels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">
          <Icon name="filter" size={16} />
          Filtrar
        </button>
        <Link to="/app/carrinhos">Limpar</Link>
        <details
          className="oa-filters-extra"
          open={
            ["company", "customer", "sku", "from", "to", "min", "max"].some(
              (key) => params.has(key),
            ) || undefined
          }
        >
          <summary>
            Mais filtros: empresa, cliente, SKU, período e valor
          </summary>
          <div>
            {[
              ["company", "Empresa"],
              ["customer", "Cliente"],
              ["sku", "SKU"],
            ].map(([name, label]) => (
              <label className="oa-field" key={name}>
                {label}
                <input name={name} defaultValue={params.get(name) || ""} />
              </label>
            ))}
            {[
              ["from", "De"],
              ["to", "Até"],
            ].map(([name, label]) => (
              <label className="oa-field" key={name}>
                {label}
                <input
                  type="date"
                  name={name}
                  defaultValue={params.get(name) || ""}
                />
              </label>
            ))}
            {[
              ["min", "Valor mínimo (R$)"],
              ["max", "Valor máximo (R$)"],
            ].map(([name, label]) => (
              <label className="oa-field" key={name}>
                {label}
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  name={name}
                  defaultValue={params.get(name) || ""}
                />
              </label>
            ))}
          </div>
        </details>
      </Form>
      <Card className="oa-table-card" title="Carrinhos salvos" icon="cart">
        <div
          className="oa-table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Lista de carrinhos"
        >
          <table aria-label="Carrinhos salvos">
            <thead>
              <tr>
                {[
                  "Empresa",
                  "Cliente / local B2B",
                  "Modelos",
                  "Peças",
                  "Subtotal Brasil",
                  "Subtotal China",
                  "Valor total",
                  "Última movimentação",
                  "Status",
                  "Ações",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, index) => {
                const next = new URLSearchParams(params);
                next.set("cart", row.id);
                return (
                  <Fragment key={row.id}>
                    {(index === 0 ||
                      (row.companyId || row.id) !==
                        (report.rows[index - 1].companyId ||
                          report.rows[index - 1].id)) && (
                      <tr className="oa-company-group">
                        <th colSpan={10} scope="colgroup">
                          {row.companyName || "Empresa a confirmar"}
                          {row.companyId && (
                            <small>Shopify #{row.companyId}</small>
                          )}
                        </th>
                      </tr>
                    )}
                    <tr>
                      <td>
                        <strong>{row.companyName || "A confirmar"}</strong>
                        {row.companyLinkStatus !== "VERIFIED" && (
                          <small>Vínculo a confirmar</small>
                        )}
                      </td>
                      <td>
                        <Link to={"?" + next}>
                          {row.customerName || `Cliente #${row.customerId}`}
                        </Link>
                        <small>
                          {row.companyLocationName || "Local a confirmar"}
                          {row.companyLocationId
                            ? ` · #${row.companyLocationId}`
                            : ""}
                        </small>
                      </td>
                      <td>{row.models}</td>
                      <td>{row.pieces}</td>
                      <td className="oa-number">{money(row.brazilTotal)}</td>
                      <td className="oa-number">{money(row.chinaTotal)}</td>
                      <td className="oa-number">
                        <strong>{money(row.total)}</strong>
                      </td>
                      <td className="oa-number">
                        {formatDate(row.updatedAt)}
                        <small>Expira: {formatDate(row.expiresAt)}</small>
                      </td>
                      <td>
                        <span
                          className={`oa-badge oa-tone-${row.displayStatus === "ACTIVE" ? "green" : row.displayStatus === "DRAFT_GENERATED" ? "blue" : "amber"}`}
                        >
                          {labels[row.displayStatus]}
                        </span>
                        {row.draft?.hasChanges && (
                          <small>Alterações posteriores ao rascunho</small>
                        )}
                      </td>
                      <td>
                        <Link
                          to={"?" + next}
                          aria-label={`Ver carrinho de ${row.customerName || row.customerId}`}
                        >
                          <Icon name="eye" size={18} />
                        </Link>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {!report.rows.length && (
          <Empty>
            Nenhum carrinho encontrado para os filtros selecionados.
          </Empty>
        )}
      </Card>
      <footer className="oa-pagination">
        <span>
          {report.total} carrinhos · Página {report.page} de {report.pages}
        </span>
        <nav aria-label="Páginas de carrinhos">
          {report.page > 1 && (
            <Link to={pageLink(report.page - 1)}>← Anterior</Link>
          )}
          {report.page < report.pages && (
            <Link to={pageLink(report.page + 1)}>Próxima →</Link>
          )}
        </nav>
      </footer>
      <p className="oa-note">
        Valores estimados pelo catálogo Admin, sem frete. Carrinhos agrupados
        por empresa; cada comprador e local mantém seu registro separado.
      </p>
    </main>
  );
}
