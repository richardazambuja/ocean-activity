/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", {"roles": ["region"]}] */
// Named scroll regions are focusable so tables can be scrolled with the keyboard.
import { useMemo, useState } from "react";
import { Link, useLoaderData } from "react-router";
import type { LoaderFunctionArgs } from "react-router";
import type { Prisma } from "@prisma/client";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import {
  Card,
  Empty,
  EventBadge,
  Icon,
  Metrics,
  PageHeader,
} from "../ui/OceanUI";

const PAGE_SIZE = 50;
const SHOPIFY_PRODUCT_PREFIX = "gid://shopify/Product/";

const EVENT_LABELS: Record<string, string> = {
  page_viewed: "Visitou uma página",
  product_viewed: "Visualizou um produto",
  product_added_to_cart: "Adicionou ao carrinho",
};

function normalizeProductId(id: string | null): string | null {
  if (!id) return null;
  if (/^\d+$/.test(id)) return `${SHOPIFY_PRODUCT_PREFIX}${id}`;
  if (/^gid:\/\/shopify\/Product\/\d+$/.test(id)) return id;
  return null;
}

function formatDateTime(value: Date): string {
  return value.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const customerId = params.customerId;

  if (!customerId || !/^\d{1,20}$/.test(customerId)) {
    throw new Response("Cliente inválido", { status: 400 });
  }

  const where: Prisma.ActivityEventWhereInput = {
    shop: session.shop,
    customerId,
    customerIdVerified: true,
    eventName: { not: "authenticated_proxy_request" },
  };

  const exists = await prisma.activityEvent.findFirst({
    where,
    select: { eventId: true },
  });
  if (!exists) {
    throw new Response("Nenhuma atividade verificada para este cliente", {
      status: 404,
    });
  }

  const url = new URL(request.url);
  const cursor = url.searchParams.get("cursor");
  if (
    cursor &&
    (cursor.length > 128 ||
      !(await prisma.activityEvent.findFirst({
        where: { ...where, eventId: cursor },
        select: { eventId: true },
      })))
  ) {
    throw new Response("Página de histórico inválida", { status: 400 });
  }

  const [pageResults, eventTotals, productGroups] = await Promise.all([
    prisma.activityEvent.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { eventId: "desc" }],
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { eventId: cursor }, skip: 1 } : {}),
    }),
    prisma.activityEvent.groupBy({
      by: ["eventName"],
      where,
      _count: { _all: true },
    }),
    prisma.activityEvent.groupBy({
      by: ["productId"],
      where: {
        ...where,
        eventName: { in: ["product_viewed", "product_added_to_cart"] },
        productId: { not: null },
      },
      _count: { _all: true },
      _sum: { quantity: true },
      orderBy: { _count: { eventId: "desc" } },
      take: 12,
    }),
  ]);

  const hasMore = pageResults.length > PAGE_SIZE;
  const currentPage = pageResults.slice(0, PAGE_SIZE);
  const nextCursor = hasMore
    ? (currentPage[currentPage.length - 1]?.eventId ?? null)
    : null;

  const productIds = [
    ...new Set(
      [
        ...currentPage.map((event) => event.productId),
        ...productGroups.map((group) => group.productId),
      ]
        .map(normalizeProductId)
        .filter((id): id is string => id !== null),
    ),
  ].slice(0, 100);

  const productInfo = new Map<
    string,
    { title: string; imageUrl: string | null }
  >();
  let customerName = `Cliente Shopify #${customerId}`;
  let companyProfilesAvailable = false;
  const companies = new Map<
    string,
    {
      id: string;
      name: string;
      locations: Array<{ id: string; name: string }>;
    }
  >();

  // Consultas feitas somente no servidor, sob autenticação do Admin da loja.
  try {
    const response = await admin.graphql(
      `#graphql
      query OceanCustomerProfile($customerId: ID!, $productIds: [ID!]!) {
        customer(id: $customerId) {
          firstName
          lastName
          companyContactProfiles {
            id
            company {
              id
              name
            }
            roleAssignments(first: 25) {
              nodes {
                companyLocation {
                  id
                  name
                }
              }
            }
          }
        }
        nodes(ids: $productIds) {
          id
          ... on Product {
            title
            featuredImage { url }
          }
        }
      }`,
      {
        variables: {
          customerId: `gid://shopify/Customer/${customerId}`,
          productIds,
        },
      },
    );

    const result = (await response.json()) as {
      data?: {
        customer?: {
          firstName?: string | null;
          lastName?: string | null;
          companyContactProfiles?: Array<{
            id: string;
            company: { id: string; name: string };
            roleAssignments?: {
              nodes: Array<{
                companyLocation?: { id: string; name: string } | null;
              }>;
            } | null;
          }>;
        } | null;
        nodes?: Array<{
          id: string;
          title?: string | null;
          featuredImage?: { url?: string | null } | null;
        } | null>;
      };
      errors?: Array<{ message?: string }>;
    };

    if (result.errors?.length) {
      console.warn(
        "[Ocean Activity] Dados adicionais de cliente/produto indisponíveis",
      );
    } else {
      const name = [
        result.data?.customer?.firstName,
        result.data?.customer?.lastName,
      ]
        .filter(
          (part): part is string =>
            typeof part === "string" && part.trim().length > 0,
        )
        .map((part) => part.trim())
        .join(" ");
      if (name) customerName = name;

      // OceanB2BCompanyAssociations: exibimos vínculos cadastrais,
      // não atribuímos atividades a uma empresa/unidade específica.
      if (result.data?.customer) {
        companyProfilesAvailable = true;
        for (const contact of result.data.customer.companyContactProfiles ??
          []) {
          const company = contact.company;
          if (!company?.id || !company?.name) continue;

          let entry = companies.get(company.id);
          if (!entry) {
            entry = { id: company.id, name: company.name, locations: [] };
            companies.set(company.id, entry);
          }

          for (const assignment of contact.roleAssignments?.nodes ?? []) {
            const location = assignment.companyLocation;
            if (
              location?.id &&
              location?.name &&
              !entry.locations.some((existing) => existing.id === location.id)
            ) {
              entry.locations.push({ id: location.id, name: location.name });
            }
          }
        }
      }

      for (const product of result.data?.nodes ?? []) {
        if (product?.id && typeof product.title === "string") {
          productInfo.set(product.id, {
            title: product.title,
            imageUrl: product.featuredImage?.url ?? null,
          });
        }
      }
    }
  } catch {
    console.warn(
      "[Ocean Activity] Erro consultando detalhes do cliente no Admin",
    );
  }

  const counts = Object.fromEntries(
    eventTotals.map((event) => [event.eventName, event._count._all]),
  );
  const totalCount = eventTotals.reduce(
    (sum, event) => sum + event._count._all,
    0,
  );

  const activities = currentPage.map((event) => {
    const info = productInfo.get(normalizeProductId(event.productId) ?? "");
    return {
      id: event.eventId,
      event: event.eventName,
      eventLabel: EVENT_LABELS[event.eventName] ?? event.eventName,
      occurredAt: formatDateTime(event.occurredAt),
      pageUrl: event.pageUrl,
      productTitle: info?.title ?? null,
      productImageUrl: info?.imageUrl ?? null,
      quantity: event.quantity,
    };
  });

  const topProducts = productGroups.map((group) => {
    const info = productInfo.get(normalizeProductId(group.productId) ?? "");
    return {
      id: group.productId,
      title:
        info?.title ??
        (group.productId
          ? `Produto #${group.productId.replace(SHOPIFY_PRODUCT_PREFIX, "")}`
          : "Produto sem ID"),
      imageUrl: info?.imageUrl ?? null,
      interactions: group._count._all,
      unitsAdded: group._sum.quantity ?? 0,
    };
  });

  return {
    customerId,
    customerName,
    companies: [...companies.values()],
    companyProfilesAvailable,
    totalCount,
    counts: {
      pages: counts.page_viewed ?? 0,
      products: counts.product_viewed ?? 0,
      carts: counts.product_added_to_cart ?? 0,
    },
    topProducts,
    activities,
    nextCursor,
    hasMore,
  };
}

export default function CustomerProfile() {
  const profile = useLoaderData<typeof loader>();
  const [eventFilter, setEventFilter] = useState("Todos");
  const displayed = useMemo(
    () =>
      profile.activities.filter(
        (event) => eventFilter === "Todos" || event.event === eventFilter,
      ),
    [profile.activities, eventFilter],
  );
  return (
    <main className="oa-page">
      <PageHeader
        title={profile.customerName}
        icon="users"
        description={`Cliente Shopify #${profile.customerId} · Histórico de atividades verificadas`}
        back={{ to: "/app/clientes", label: "Clientes monitorados" }}
      />
      <Metrics
        items={[
          {
            label: "Atividades registradas",
            value: profile.totalCount,
            icon: "activity",
            note: "Registros disponíveis deste cliente",
          },
          {
            label: "Páginas visitadas",
            value: profile.counts.pages,
            icon: "eye",
            tone: "purple",
          },
          {
            label: "Produtos visualizados",
            value: profile.counts.products,
            icon: "box",
            tone: "amber",
          },
          {
            label: "Adições ao carrinho",
            value: profile.counts.carts,
            icon: "cart",
            tone: "green",
          },
        ]}
      />
      <div className="oa-grid oa-grid-detail">
        <Card title="Linha do tempo" icon="clock" className="oa-table-card">
          <div className="oa-filters" style={{ padding: "0 20px" }}>
            <label className="oa-field">
              Atividades nesta página
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                aria-label="Filtrar eventos desta página"
              >
                <option value="Todos">Todos os eventos desta página</option>
                <option value="page_viewed">Páginas visitadas</option>
                <option value="product_viewed">Produtos visualizados</option>
                <option value="product_added_to_cart">
                  Adições ao carrinho
                </option>
              </select>
            </label>
          </div>

          <div
            className="oa-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Linha do tempo com rolagem horizontal"
          >
            <table aria-label="Linha do tempo do cliente">
              <thead>
                <tr>
                  {[
                    "Data e horário",
                    "Atividade",
                    "Página / produto",
                    "Qtd.",
                  ].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayed.map((event) => (
                  <tr key={event.id}>
                    <td className="oa-number">{event.occurredAt}</td>
                    <td>
                      <EventBadge event={event.event} />
                    </td>
                    <td>
                      {event.productTitle ? (
                        <div className="oa-product">
                          {event.productImageUrl && (
                            <img
                              src={event.productImageUrl}
                              alt=""
                              width={43}
                              height={43}
                              loading="lazy"
                            />
                          )}
                          <div>
                            <strong>{event.productTitle}</strong>
                            <div className="oa-url">{event.pageUrl ?? "—"}</div>
                          </div>
                        </div>
                      ) : (
                        <div className="oa-url">{event.pageUrl ?? "—"}</div>
                      )}
                    </td>
                    <td>{event.quantity ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!displayed.length && (
            <Empty>Nenhum evento deste tipo nesta página.</Empty>
          )}
          <div className="oa-pagination">
            <Link to={`/app/clientes/${profile.customerId}`}>
              Voltar aos mais recentes
            </Link>
            {profile.hasMore && profile.nextCursor && (
              <Link
                to={`/app/clientes/${profile.customerId}?cursor=${encodeURIComponent(profile.nextCursor)}`}
              >
                Ver atividades anteriores →
              </Link>
            )}
          </div>
          <p className="oa-note" style={{ padding: "0 20px" }}>
            Até 50 atividades por página · horários de Brasília.
          </p>
        </Card>
        <div className="oa-stack">
          <Card title="Dados do cliente" icon="users">
            <dl className="oa-kv">
              <div>
                <dt>Comprador</dt>
                <dd>{profile.customerName}</dd>
              </div>
              <div>
                <dt>ID Shopify</dt>
                <dd>#{profile.customerId}</dd>
              </div>
            </dl>
          </Card>
          <Card title="Empresas e unidades B2B" icon="building">
            <p className="oa-note">
              Vínculos do cadastro Shopify. Não indicam em nome de qual unidade
              cada visita ocorreu.
            </p>
            {!profile.companyProfilesAvailable ? (
              <p className="oa-muted">
                Não foi possível consultar os vínculos B2B neste momento.
              </p>
            ) : !profile.companies.length ? (
              <p className="oa-muted">
                Cliente sem empresa B2B vinculada no cadastro Shopify.
              </p>
            ) : (
              profile.companies.map((company) => (
                <div className="oa-company" key={company.id}>
                  <strong>{company.name}</strong>
                  <p className="oa-muted">Unidades atribuídas ao contato</p>
                  {company.locations.length ? (
                    company.locations.map((location) => (
                      <span key={location.id} className="oa-badge">
                        {location.name}
                      </span>
                    ))
                  ) : (
                    <span className="oa-muted">
                      Nenhuma unidade retornada nas atribuições consultadas.
                    </span>
                  )}
                </div>
              ))
            )}
          </Card>
          <Card
            title="Produtos de maior interesse"
            icon="box"
            action={
              <Link to={`/app/clientes/${profile.customerId}/produtos`}>
                Ver todos os produtos →
              </Link>
            }
          >
            <p className="oa-note">
              Produtos com mais interações verificadas deste cliente, nos
              registros disponíveis.
            </p>
            {!profile.topProducts.length ? (
              <Empty>Nenhum produto identificado até o momento.</Empty>
            ) : (
              <div className="oa-product-cards">
                {profile.topProducts.map((product) => (
                  <article key={product.id ?? product.title}>
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt=""
                        width={51}
                        height={51}
                        loading="lazy"
                      />
                    ) : (
                      <div className="oa-no-photo">
                        <Icon name="box" />
                      </div>
                    )}
                    <div>
                      <strong>{product.title}</strong>
                      <small>
                        {product.interactions} interações · {product.unitsAdded}{" "}
                        un. adicionadas
                      </small>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}
