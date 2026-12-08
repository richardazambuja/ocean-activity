/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", {"roles": ["region"]}] */
// Named scroll regions are focusable so tables can be scrolled with the keyboard.
import { useMemo, useState } from "react";
import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import {
  Card,
  Empty,
  Icon,
  Metrics,
  PageHeader,
  formatDate,
  formatMoney,
} from "../ui/OceanUI";
import { DailyChart } from "../ui/Charts";

// Read only the local references already maintained by the approved draft flow.
// No status of conversion, cancellation or external order is inferred here.
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const params = new URL(request.url).searchParams;
  const rawPage = params.get("page") ?? "1";
  if (!/^[1-9]\d{0,3}$/.test(rawPage))
    throw new Response("Página inválida", { status: 400 });
  const page = Number(rawPage);
  const now = new Date();
  const where = {
    shop: session.shop,
    stage: "SUCCESS",
    draftId: { not: null },
    expiresAt: { gt: now },
    cart: { shop: session.shop, expiresAt: { gt: now } },
  };
  const [attempts, count] = await Promise.all([
    prisma.cartDraftAttempt.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * 25,
      take: 25,
      select: {
        id: true,
        shop: true,
        generation: true,
        message: true,
        cartId: true,
        customerId: true,
        cartVersion: true,
        draftId: true,
        draftName: true,
        draftTotal: true,
        createdAt: true,
        expiresAt: true,
        cart: {
          select: {
            companyName: true,
            customerName: true,
            companyLocationName: true,
            version: true,
            generation: true,
          },
        },
      },
    }),
    prisma.cartDraftAttempt.count({ where }),
  ]);
  return {
    page,
    pages: Math.max(1, Math.ceil(count / 25)),
    count,
    rows: attempts.map((a) => ({
      id: a.id,
      cartId: a.cartId,
      customerId: a.customerId,
      name: a.draftName || a.draftId!.replace("gid://shopify/DraftOrder/", "#"),
      total: a.draftTotal,
      company: a.cart.companyName,
      buyer: a.cart.customerName,
      location: a.cart.companyLocationName,
      cartVersion: a.cartVersion,
      hasChanges:
        a.cart.version !== a.cartVersion || a.cart.generation !== a.generation,
      createdAt: a.createdAt.toISOString(),
      expiresAt: a.expiresAt.toISOString(),
      url: /^gid:\/\/shopify\/DraftOrder\/\d+$/.test(a.draftId!)
        ? `https://admin.shopify.com/store/${session.shop.replace(/\.myshopify\.com$/, "")}/draft_orders/${a.draftId!.split("/").pop()}`
        : null,
    })),
  };
}

export default function Drafts() {
  const data = useLoaderData<typeof loader>();
  const [search, setSearch] = useState("");
  const rows = useMemo(
    () =>
      data.rows.filter((r) =>
        [r.company, r.buyer, r.name, r.customerId]
          .join(" ")
          .toLocaleLowerCase("pt-BR")
          .includes(search.toLocaleLowerCase("pt-BR")),
      ),
    [data.rows, search],
  );
  const knownTotals = rows.filter(
    (r): r is typeof r & { total: number } => r.total !== null,
  );
  const total = knownTotals.reduce((sum, r) => sum + r.total, 0);
  const daily = new Map<string, number>();
  for (const row of [...rows].reverse()) {
    const day = new Date(row.createdAt).toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    });
    daily.set(day, (daily.get(day) ?? 0) + 1);
  }
  return (
    <main className="oa-page">
      <PageHeader
        title="Rascunhos"
        icon="file"
        description="Pedidos de rascunho gerados pelo aplicativo a partir dos carrinhos salvos."
      />
      <Metrics
        items={[
          {
            label: "Rascunhos nesta página",
            value: rows.length,
            icon: "file",
            note: `${data.count} referências locais disponíveis`,
          },
          {
            label: "Valor total conhecido",
            value: knownTotals.length ? formatMoney(total) : "—",
            icon: "money",
            tone: "purple",
            note: `${knownTotals.length} rascunhos com valor nesta página`,
          },
          {
            label: "Ticket médio conhecido",
            value: knownTotals.length
              ? formatMoney(Math.round(total / knownTotals.length))
              : "—",
            icon: "chart",
            tone: "green",
            note: "Calculado sobre os valores disponíveis",
          },
        ]}
      />
      <div className="oa-grid oa-grid-charts">
        <Card title="Rascunhos por dia" icon="chart">
          <DailyChart
            points={[...daily].map(([label, value]) => ({ label, value }))}
            label="Referências locais exibidas nesta página · data de criação do registro"
          />
        </Card>
        <Card title="Acompanhamento dos rascunhos" icon="file">
          <p className="oa-note">
            Esta lista exibe as referências locais de rascunhos gerados com
            sucesso pelo aplicativo, enquanto disponíveis na retenção.
          </p>
          <p className="oa-note">
            Abra o rascunho na Shopify para consultar sua situação atual e
            revisar os valores, frete e demais condições antes da finalização.
          </p>
          <Link className="oa-button" to="/app/carrinhos">
            <Icon name="cart" size={17} />
            Consultar carrinhos
          </Link>
        </Card>
      </div>
      <section className="oa-card oa-filters" aria-label="Buscar rascunhos">
        <label className="oa-field oa-field-wide">
          Buscar nesta página
          <div className="oa-search">
            <Icon name="search" size={18} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Empresa, comprador ou número do rascunho"
            />
          </div>
        </label>
        <button type="button" onClick={() => setSearch("")}>
          Limpar
        </button>
      </section>
      <Card className="oa-table-card" title="Rascunhos gerados" icon="file">
        <div
          className="oa-table-scroll"
          role="region"
          tabIndex={0}
          aria-label="Rascunhos com rolagem horizontal"
        >
          <table aria-label="Rascunhos gerados pelo aplicativo">
            <thead>
              <tr>
                {[
                  "Rascunho",
                  "Empresa / local B2B",
                  "Comprador",
                  "Valor registrado",
                  "Referência local",
                  "Registro criado em",
                  "Ações",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer">
                        {r.name}
                      </a>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td>
                    <strong>{r.company || "Empresa a confirmar"}</strong>
                    <small>{r.location || "Local a confirmar"}</small>
                  </td>
                  <td>{r.buyer || `Cliente #${r.customerId}`}</td>
                  <td className="oa-number">
                    {r.total === null ? "Não disponível" : formatMoney(r.total)}
                  </td>
                  <td>
                    <span className="oa-badge oa-tone-blue">
                      Rascunho gerado
                    </span>
                    <small>
                      Versão {r.cartVersion}
                      {r.hasChanges
                        ? " · Carrinho com alterações posteriores"
                        : ""}
                    </small>
                  </td>
                  <td className="oa-number">{formatDate(r.createdAt)}</td>
                  <td>
                    <Link
                      className="oa-number"
                      to={`/app/carrinhos?cart=${encodeURIComponent(r.cartId)}`}
                    >
                      Ver carrinho →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty>Nenhum rascunho encontrado nesta página.</Empty>
        )}
      </Card>
      <div className="oa-pagination">
        <span>
          {data.count} referências locais · Página {data.page} de {data.pages}
        </span>
        <nav aria-label="Páginas de rascunhos">
          {data.page > 1 && (
            <Link to={`?page=${data.page - 1}`}>← Anterior</Link>
          )}
          {data.page < data.pages && (
            <Link to={`?page=${data.page + 1}`}>Próxima →</Link>
          )}
        </nav>
      </div>
      <p className="oa-note">
        Nomes e vínculos correspondem ao cadastro atual do carrinho. O valor é o
        registrado na geração, quando disponível. A situação atual na Shopify
        pode ter mudado.
      </p>
    </main>
  );
}
