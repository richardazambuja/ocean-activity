/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", {"roles": ["region"]}] */
// Named scroll regions are focusable so tables can be scrolled with the keyboard.
import { useMemo, useState } from "react";
import { Link, useLoaderData } from "react-router";
import type { LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { Card, Empty, Icon, Metrics, PageHeader } from "../ui/OceanUI";

const PAGE_SIZE = 25;
const TRACKED_EVENTS = [
  "page_viewed",
  "product_viewed",
  "product_added_to_cart",
];

type CompanyProfile = {
  id: string;
  name: string;
};

type CustomerNode = {
  id: string;
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  companyContactProfiles?: Array<{
    company?: { id: string; name: string } | null;
  }> | null;
};

function formatLastVisit(date: Date | null): string {
  if (!date) return "—";
  return date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const pageParam = url.searchParams.get("page") ?? "1";
  const pageNumber = Number(pageParam);

  if (!/^[1-9]\d{0,3}$/.test(pageParam) || !Number.isSafeInteger(pageNumber)) {
    throw new Response("Página inválida", { status: 400 });
  }

  // Apenas atividade de navegação com identidade validada pelo backend.
  // Eventos técnicos e IDs informados sem validação não entram nesta lista.
  const where = {
    shop: session.shop,
    customerIdVerified: true,
    customerId: { not: null },
    eventName: { in: TRACKED_EVENTS },
  };

  const groups = await prisma.activityEvent.groupBy({
    by: ["customerId"],
    where,
    _count: { _all: true },
    _max: { occurredAt: true },
    orderBy: { _max: { occurredAt: "desc" } },
    skip: (pageNumber - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });

  const hasNext = groups.length > PAGE_SIZE;
  const current = groups.slice(0, PAGE_SIZE);
  const ids = current
    .map((row) => row.customerId)
    .filter(
      (id): id is string => typeof id === "string" && /^\d{1,20}$/.test(id),
    );

  const counts = ids.length
    ? await prisma.activityEvent.groupBy({
        by: ["customerId", "eventName"],
        where: {
          shop: session.shop,
          customerIdVerified: true,
          customerId: { in: ids },
          eventName: { in: TRACKED_EVENTS },
        },
        _count: { _all: true },
      })
    : [];

  const countMap = new Map<string, Record<string, number>>();
  for (const row of counts) {
    if (!row.customerId) continue;
    const prev = countMap.get(row.customerId) ?? {};
    prev[row.eventName] = row._count._all;
    countMap.set(row.customerId, prev);
  }

  const details = new Map<
    string,
    { name: string; companies: CompanyProfile[] }
  >();
  let shopifyCustomerDataAvailable = ids.length === 0;

  if (ids.length) {
    try {
      const response = await admin.graphql(
        `#graphql
        query OceanMonitoredCustomers($ids: [ID!]!) {
          nodes(ids: $ids) {
            id
            ... on Customer {
              displayName
              firstName
              lastName
              companyContactProfiles {
                company { id name }
              }
            }
          }
        }`,
        { variables: { ids: ids.map((id) => `gid://shopify/Customer/${id}`) } },
      );

      const result = (await response.json()) as {
        data?: { nodes?: Array<CustomerNode | null> };
        errors?: Array<{ message?: string }>;
      };
      if (result.errors?.length || !Array.isArray(result.data?.nodes)) {
        throw new Error("Não foi possível consultar os dados de clientes");
      }

      shopifyCustomerDataAvailable = true;
      for (const node of result.data.nodes) {
        if (!node?.id?.startsWith("gid://shopify/Customer/")) continue;
        const id = node.id.slice("gid://shopify/Customer/".length);
        if (!ids.includes(id)) continue;

        const fullName = [node.firstName, node.lastName]
          .filter(
            (part): part is string =>
              typeof part === "string" && part.trim().length > 0,
          )
          .map((part) => part.trim())
          .join(" ");
        const name =
          fullName || node.displayName?.trim() || `Cliente Shopify #${id}`;

        const companies = new Map<string, CompanyProfile>();
        for (const profile of node.companyContactProfiles ?? []) {
          const company = profile.company;
          if (!company?.id || !company?.name) continue;
          const entry = companies.get(company.id) ?? {
            id: company.id,
            name: company.name,
          };
          companies.set(company.id, entry);
        }
        details.set(id, { name, companies: [...companies.values()] });
      }
    } catch (error) {
      console.warn(
        "[Ocean Activity] Consulta dos clientes B2B indisponível:",
        error instanceof Error ? error.message : "Erro desconhecido",
      );
    }
  }

  return {
    page: pageNumber,
    hasNext,
    shopifyCustomerDataAvailable,
    customers: current
      .filter(
        (row): row is typeof row & { customerId: string } =>
          typeof row.customerId === "string",
      )
      .map((row) => {
        const id = row.customerId;
        const item = details.get(id);
        const totals = countMap.get(id) ?? {};
        return {
          id,
          name: item?.name ?? `Cliente Shopify #${id}`,
          companies: item?.companies ?? [],
          companiesKnown: Boolean(item) && shopifyCustomerDataAvailable,
          lastSeen: formatLastVisit(row._max.occurredAt),
          visits: totals.page_viewed ?? 0,
          productViews: totals.product_viewed ?? 0,
          cartEvents: totals.product_added_to_cart ?? 0,
          events: row._count._all,
        };
      }),
  };
}

export default function MonitoredCustomers() {
  const data = useLoaderData<typeof loader>();
  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("Todas");
  const companyOptions = useMemo(
    () =>
      [
        ...new Set(
          data.customers.flatMap((c) =>
            c.companies.map((company) => company.name),
          ),
        ),
      ].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [data.customers],
  );
  const filtered = useMemo(() => {
    const term = search.toLocaleLowerCase("pt-BR").trim();
    return data.customers.filter(
      (customer) =>
        (companyFilter === "Todas" ||
          customer.companies.some((c) => c.name === companyFilter)) &&
        (!term ||
          [customer.name, customer.id, ...customer.companies.map((c) => c.name)]
            .join(" ")
            .toLocaleLowerCase("pt-BR")
            .includes(term)),
    );
  }, [data.customers, search, companyFilter]);
  return (
    <main className="oa-page">
      <PageHeader
        title="Clientes monitorados"
        icon="users"
        description="Clientes com atividades de navegação identificadas e verificadas na loja."
      />
      <Metrics
        items={[
          {
            label: "Clientes nesta página",
            value: filtered.length,
            icon: "users",
            tone: "purple",
            note: "Conforme os filtros desta página",
          },
          {
            label: "Visitas a páginas",
            value: filtered.reduce((n, c) => n + c.visits, 0),
            icon: "activity",
            note: "Registros dos clientes exibidos",
          },
          {
            label: "Visualizações de produto",
            value: filtered.reduce((n, c) => n + c.productViews, 0),
            icon: "eye",
            note: "Registros dos clientes exibidos",
          },
          {
            label: "Adições ao carrinho",
            value: filtered.reduce((n, c) => n + c.cartEvents, 0),
            icon: "cart",
            tone: "green",
            note: "Registros dos clientes exibidos",
          },
        ]}
      />
      {!data.shopifyCustomerDataAvailable && (
        <p role="status" className="oa-notice oa-notice-warning">
          Não foi possível consultar nomes e empresas na Shopify. Os
          identificadores e as contagens registradas continuam disponíveis.
        </p>
      )}
      <section className="oa-card oa-filters" aria-label="Encontrar cliente">
        <label className="oa-field oa-field-wide" htmlFor="ocean-search">
          Nome, ID ou empresa
          <div className="oa-search">
            <Icon name="search" size={18} />
            <input
              id="ocean-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar nesta página"
            />
          </div>
        </label>
        <label className="oa-field" htmlFor="ocean-company">
          Empresa vinculada
          <select
            id="ocean-company"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
          >
            <option value="Todas">Todas as empresas desta página</option>
            {companyOptions.map((name) => (
              <option value={name} key={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setSearch("");
            setCompanyFilter("Todas");
          }}
        >
          Limpar
        </button>
      </section>
      <Card
        className="oa-table-card"
        title="Clientes com atividade verificada"
        icon="users"
        action={
          <span className="oa-muted" role="status">
            {filtered.length} clientes · Página {data.page}
          </span>
        }
      >
        <div
          className="oa-table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Lista de clientes com rolagem horizontal"
        >
          <table aria-label="Clientes monitorados">
            <thead>
              <tr>
                {[
                  "Cliente",
                  "Empresas B2B",
                  "Última atividade",
                  "Páginas",
                  "Produtos",
                  "Adições ao carrinho",
                  "Ficha",
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/app/clientes/${c.id}`}>{c.name}</Link>
                    <small>Shopify #{c.id}</small>
                  </td>
                  <td>
                    {!c.companiesKnown
                      ? "Vínculo indisponível"
                      : !c.companies.length
                        ? "Sem vínculo B2B"
                        : c.companies
                            .map((company) => company.name)
                            .join(" · ")}
                  </td>
                  <td className="oa-number">{c.lastSeen}</td>
                  <td>{c.visits}</td>
                  <td>{c.productViews}</td>
                  <td>{c.cartEvents}</td>
                  <td>
                    <Link className="oa-number" to={`/app/clientes/${c.id}`}>
                      Ver histórico →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && (
          <Empty>Nenhum cliente encontrado com os filtros atuais.</Empty>
        )}
        <div className="oa-pagination">
          {data.page > 1 ? (
            <Link to={`/app/clientes?page=${data.page - 1}`}>
              ← Página anterior
            </Link>
          ) : (
            <span>Primeira página</span>
          )}
          {data.hasNext ? (
            <Link to={`/app/clientes?page=${data.page + 1}`}>
              Próxima página →
            </Link>
          ) : (
            <span>Fim dos registros</span>
          )}
        </div>
      </Card>
      <p className="oa-note">
        A busca e o filtro atuam nos {data.customers.length} clientes desta
        página. As empresas são vínculos cadastrais atuais; não indicam em nome
        de qual unidade cada visita ocorreu.
      </p>
    </main>
  );
}
