/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", {"roles": ["region"]}] */
// Named scroll regions are focusable so tables can be scrolled with the keyboard.
import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { loader } from "./read.server";
import {
  Card,
  Empty,
  EventBadge,
  Icon,
  Metrics,
  PageHeader,
  eventLabel,
} from "../ui/OceanUI";
import { DailyChart, Distribution } from "../ui/Charts";

export type Activities = Awaited<ReturnType<typeof loader>>;
const recordNote =
  "Até 100 atividades mais recentes registradas na loja. Indicadores e gráficos consideram somente esse recorte; eventos técnicos não são exibidos.";
function ActivityMetrics({ activities }: { activities: Activities }) {
  return (
    <Metrics
      items={[
        {
          label: "Atividades no recorte",
          value: activities.length,
          icon: "activity",
          note: "Registros disponíveis nesta consulta",
        },
        {
          label: "Clientes identificados",
          value: new Set(
            activities.map((a) => a.verifiedCustomerId).filter(Boolean),
          ).size,
          icon: "users",
          tone: "purple",
          note: "Identidades verificadas no recorte",
        },
        {
          label: "Adições ao carrinho",
          value: activities.filter((a) => a.event === "product_added_to_cart")
            .length,
          icon: "cart",
          tone: "green",
          note: "Eventos registrados no recorte",
        },
        {
          label: "Visualizações de produto",
          value: activities.filter((a) => a.event === "product_viewed").length,
          icon: "eye",
          tone: "blue",
          note: "Eventos registrados no recorte",
        },
      ]}
    />
  );
}
export function ActivityOverview({ activities }: { activities: Activities }) {
  const daily = new Map<string, number>();
  for (const a of [...activities].reverse())
    daily.set(a.date, (daily.get(a.date) ?? 0) + 1);
  const typeTotals = new Map<string, number>();
  for (const a of activities)
    typeTotals.set(a.event, (typeTotals.get(a.event) ?? 0) + 1);
  const palette = ["#0861f7", "#8357df", "#16b27d", "#f5b217", "#64748b"];
  const ranked = new Map<string, { id: string; name: string; count: number }>();
  for (const a of activities)
    if (a.verifiedCustomerId) {
      const prev = ranked.get(a.verifiedCustomerId);
      ranked.set(a.verifiedCustomerId, {
        id: a.verifiedCustomerId,
        name: a.customer,
        count: (prev?.count ?? 0) + 1,
      });
    }
  const top = [...ranked.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);
  return (
    <main className="oa-page">
      <PageHeader
        title="Painel"
        description="Visão geral das atividades e do acompanhamento comercial da loja."
      />
      <ActivityMetrics activities={activities} />
      <div className="oa-grid oa-grid-charts">
        <Card title="Evolução das atividades" icon="chart">
          <DailyChart
            points={[...daily].map(([label, value]) => ({ label, value }))}
            label="Atividades por dia · recorte dos últimos 100 registros"
          />
        </Card>
        <Card title="Atividades por tipo" icon="pie">
          <Distribution
            totalLabel={String(activities.length)}
            caption="Atividades"
            slices={[...typeTotals].map(([event, value], i) => ({
              label: eventLabel(event),
              value,
              color:
                (
                  {
                    product_viewed: "#0861f7",
                    product_added_to_cart: "#16a06c",
                    page_viewed: "#8357df",
                  } as Record<string, string>
                )[event] ?? palette[i % palette.length],
            }))}
          />
        </Card>
      </div>
      <div className="oa-grid oa-grid-equal">
        <Card
          title="Últimas atividades"
          icon="clock"
          action={<Link to="/app/atividades">Ver todas</Link>}
        >
          {activities.length ? (
            <ul className="oa-activity-list">
              {activities.slice(0, 4).map((a) => (
                <li key={a.id}>
                  <time className="oa-time" title={a.date}>
                    {a.time}
                  </time>
                  <span
                    className={`oa-activity-dot oa-tone-${a.event === "product_added_to_cart" ? "green" : a.event === "product_viewed" ? "blue" : "purple"}`}
                  >
                    <Icon
                      name={
                        a.event === "product_added_to_cart"
                          ? "cart"
                          : a.event === "product_viewed"
                            ? "eye"
                            : "activity"
                      }
                      size={18}
                    />
                  </span>
                  <div className="oa-activity-info">
                    <strong>{eventLabel(a.event)}</strong>
                    <small>{a.productTitle || a.detail}</small>
                  </div>
                  {a.verifiedCustomerId ? (
                    <Link to={`/app/clientes/${a.verifiedCustomerId}`}>
                      {a.customer}
                    </Link>
                  ) : (
                    <span className="oa-muted">Não identificado</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nenhuma atividade registrada.</Empty>
          )}
        </Card>
        <Card title="Clientes com mais interações" icon="users">
          {top.length ? (
            <ol className="oa-ranking">
              {top.map((c, i) => (
                <li key={c.id}>
                  <span className="oa-rank">{i + 1}</span>
                  <Link to={`/app/clientes/${c.id}`}>{c.name}</Link>
                  <span className="oa-rank-bar" aria-hidden="true">
                    <span
                      style={{ width: `${(c.count / top[0].count) * 100}%` }}
                    />
                  </span>
                  <b>{c.count}</b>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Nenhum cliente identificado neste recorte.</Empty>
          )}
          <p className="oa-note">
            Interações verificadas entre os registros desta consulta.
          </p>
        </Card>
      </div>
      <Card title="Ações rápidas" icon="arrow">
        <div className="oa-quick-actions">
          {[
            {
              to: "/app/carrinhos",
              title: "Ver carrinhos",
              description: "Acompanhe os carrinhos salvos",
              icon: "cart" as const,
              tone: "blue",
            },
            {
              to: "/app/clientes",
              title: "Clientes monitorados",
              description: "Consulte o histórico dos compradores",
              icon: "users" as const,
              tone: "purple",
            },
            {
              to: "/app/rascunhos",
              title: "Rascunhos de pedido",
              description: "Acesse os rascunhos gerados pelo app",
              icon: "file" as const,
              tone: "amber",
            },
          ].map((a) => (
            <Link
              to={a.to}
              key={a.to}
              className={`oa-quick-action oa-tone-${a.tone}`}
            >
              <Icon name={a.icon} size={27} />
              <span>
                <b>{a.title}</b>
                <small>{a.description}</small>
              </span>
              <Icon name="arrow" size={17} />
            </Link>
          ))}
        </div>
      </Card>
      <p className="oa-note">{recordNote}</p>
    </main>
  );
}

export function ActivityHistory({ activities }: { activities: Activities }) {
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("Todos");
  const [customerFilter, setCustomerFilter] = useState("Todos");
  const customers = useMemo(
    () => [...new Set(activities.map((a) => a.customer))],
    [activities],
  );
  const events = [...new Set(activities.map((a) => a.event))];
  const filtered = useMemo(
    () =>
      activities.filter(
        (a) =>
          [a.customer, a.email, a.detail, a.productTitle ?? ""].some((v) =>
            v
              .toLocaleLowerCase("pt-BR")
              .includes(search.toLocaleLowerCase("pt-BR")),
          ) &&
          (eventFilter === "Todos" || a.event === eventFilter) &&
          (customerFilter === "Todos" || a.customer === customerFilter),
      ),
    [activities, search, eventFilter, customerFilter],
  );
  return (
    <main className="oa-page">
      <PageHeader
        title="Monitoramento de atividades"
        description="Acompanhe as ações registradas dos clientes no catálogo."
      />
      <ActivityMetrics activities={filtered} />
      <section className="oa-card oa-filters" aria-label="Consultar atividades">
        <label className="oa-field oa-field-wide">
          Pesquisar cliente ou produto
          <div className="oa-search">
            <Icon name="search" size={18} />
            <input
              aria-label="Pesquisar cliente ou produto"
              placeholder="Buscar nome, página ou produto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </label>
        <label className="oa-field">
          Tipo de atividade
          <select
            aria-label="Selecionar evento"
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
          >
            <option value="Todos">Todos os eventos</option>
            {events.map((event) => (
              <option key={event} value={event}>
                {eventLabel(event)}
              </option>
            ))}
          </select>
        </label>
        <label className="oa-field">
          Cliente
          <select
            aria-label="Selecionar cliente"
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
          >
            <option value="Todos">Todos os clientes</option>
            {customers.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setSearch("");
            setEventFilter("Todos");
            setCustomerFilter("Todos");
          }}
        >
          Limpar
        </button>
      </section>
      <Card
        className="oa-table-card"
        title="Histórico de atividades"
        icon="activity"
        action={
          <span className="oa-muted" role="status">
            {filtered.length} registros
          </span>
        }
      >
        <div
          className="oa-table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Histórico de atividades com rolagem horizontal"
        >
          <table aria-label="Histórico de atividades">
            <thead>
              <tr>
                {[
                  "Data e hora",
                  "Cliente / comprador",
                  "Atividade",
                  "Detalhes",
                  "Qtd.",
                  "Ações",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td className="oa-number">
                    {a.date}
                    <small>{a.time}</small>
                  </td>
                  <td>
                    {a.verifiedCustomerId ? (
                      <Link to={`/app/clientes/${a.verifiedCustomerId}`}>
                        {a.customer}
                      </Link>
                    ) : (
                      <strong>{a.customer}</strong>
                    )}
                    <small>
                      {a.verifiedCustomerId
                        ? `Shopify #${a.verifiedCustomerId}`
                        : "Identidade não verificada"}
                    </small>
                  </td>
                  <td>
                    <EventBadge event={a.event} />
                  </td>
                  <td>
                    {a.productTitle ? (
                      <div className="oa-product">
                        {a.productImageUrl && (
                          <img
                            src={a.productImageUrl}
                            alt=""
                            loading="lazy"
                            width={43}
                            height={43}
                          />
                        )}
                        <div>
                          <strong>{a.productTitle}</strong>
                          <div className="oa-url">{a.detail}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="oa-url">{a.detail}</div>
                    )}
                  </td>
                  <td>{a.quantity ?? "—"}</td>
                  <td>
                    {a.verifiedCustomerId ? (
                      <Link
                        className="oa-number"
                        to={`/app/clientes/${a.verifiedCustomerId}`}
                      >
                        Ver cliente →
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && <Empty>Nenhuma atividade encontrada.</Empty>}
      </Card>
      <p className="oa-note">
        {recordNote} Busca e filtros são aplicados aos registros carregados.
        Horários de Brasília.
      </p>
    </main>
  );
}
