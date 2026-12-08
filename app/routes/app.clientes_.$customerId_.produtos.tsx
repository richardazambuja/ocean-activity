// Ocean Activity: pagina completa de produtos (sem limite total; 36 por pagina).
// Rota flatRoutes: /app/clientes/:customerId/produtos
// O '_' depois de $customerId evita aninhamento na ficha que nao tem Outlet.
import { Link, useLoaderData } from "react-router";
import type { LoaderFunctionArgs } from "react-router";
import type { Prisma } from "@prisma/client";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { Card, Empty, Icon, PageHeader } from "../ui/OceanUI";

const PAGE_SIZE = 36;
const SHOPIFY_PRODUCT_PREFIX = "gid://shopify/Product/";

type ProductNode = {
  id: string;
  title?: string | null;
  featuredImage?: { url?: string | null } | null;
};

function normalizeProductId(id: string | null): string | null {
  if (!id) return null;
  if (/^\d+$/.test(id)) return `${SHOPIFY_PRODUCT_PREFIX}${id}`;
  if (/^gid:\/\/shopify\/Product\/\d+$/.test(id)) return id;
  return null;
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);
  const customerId = params.customerId;
  if (!customerId || !/^\d{1,20}$/.test(customerId)) {
    throw new Response("Cliente inválido", { status: 400 });
  }

  const pageRaw = new URL(request.url).searchParams.get("page") ?? "1";
  if (!/^[1-9]\d{0,5}$/.test(pageRaw)) {
    throw new Response("Página inválida", { status: 400 });
  }
  const page = Number(pageRaw);

  // Exatamente o mesmo critério seguro da ficha individual:
  // somente eventos da loja atual com customerId validado pelo backend.
  const where: Prisma.ActivityEventWhereInput = {
    shop: session.shop,
    customerId,
    customerIdVerified: true,
    eventName: { in: ["product_viewed", "product_added_to_cart"] },
    productId: { not: null },
  };

  // Paginação no banco: nao carrega todos os grupos numa unica resposta.
  // Cada produto permanece acessivel em alguma pagina, sem teto de 12/100.
  const groups = await prisma.activityEvent.groupBy({
    by: ["productId"],
    where,
    _count: { _all: true },
    _sum: { quantity: true },
    orderBy: [{ _count: { eventId: "desc" } }, { productId: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  const hasNext = groups.length > PAGE_SIZE;
  const current = groups.slice(0, PAGE_SIZE);

  const productIds = [
    ...new Set(
      current
        .map((group) => normalizeProductId(group.productId))
        .filter((id): id is string => id !== null),
    ),
  ];

  let customerName = `Cliente Shopify #${customerId}`;
  const productInfo = new Map<
    string,
    { title: string; imageUrl: string | null }
  >();

  // Maximo 36 IDs por request, bem abaixo do limite da consulta nodes.
  try {
    const response = await admin.graphql(
      `#graphql
      query OceanAllInteractedProducts($customerId: ID!, $productIds: [ID!]!) {
        customer(id: $customerId) {
          firstName
          lastName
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
        } | null;
        nodes?: Array<ProductNode | null>;
      };
      errors?: Array<{ message?: string }>;
    };
    if (result.errors?.length) {
      console.warn(
        "[Ocean Activity] Shopify retornou erro ao enriquecer produtos da lista completa",
      );
    } else {
      const name = [
        result.data?.customer?.firstName,
        result.data?.customer?.lastName,
      ]
        .filter(
          (value): value is string =>
            typeof value === "string" && value.trim().length > 0,
        )
        .map((value) => value.trim())
        .join(" ");
      if (name) customerName = name;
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
      "[Ocean Activity] Detalhes dos produtos indisponíveis no Admin",
    );
  }

  const products = current.map((group) => {
    const normalized = normalizeProductId(group.productId);
    const info = productInfo.get(normalized ?? "");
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

  return { customerId, customerName, products, page, hasNext };
}

export default function AllInteractedProducts() {
  const data = useLoaderData<typeof loader>();
  const backUrl = `/app/clientes/${data.customerId}`;
  const pageUrl = (page: number) => `${backUrl}/produtos?page=${page}`;
  return (
    <main className="oa-page">
      <PageHeader
        title="Todos os produtos com interação"
        icon="box"
        description={`${data.customerName} · Cliente Shopify #${data.customerId}`}
        back={{ to: backUrl, label: "Histórico do cliente" }}
      />
      <Card
        title="Produtos com atividade registrada"
        icon="box"
        action={<span className="oa-muted">Página {data.page}</span>}
      >
        <p className="oa-note">
          Produtos visualizados ou adicionados ao carrinho, ordenados por
          interações verificadas. Até 36 produtos por página, com acesso às
          páginas seguintes.
        </p>
        {!data.products.length ? (
          <Empty>Nenhum produto com interação verificada nesta página.</Empty>
        ) : (
          <div className="oa-all-products">
            {data.products.map((product) => (
              <article key={product.id ?? product.title}>
                {product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={product.title}
                    width={60}
                    height={60}
                    loading="lazy"
                  />
                ) : (
                  <span className="oa-no-photo">
                    <Icon name="box" />
                  </span>
                )}
                <div>
                  <strong>{product.title}</strong>
                  <small>
                    {product.interactions} interações · {product.unitsAdded} un.
                    adicionadas
                  </small>
                </div>
              </article>
            ))}
          </div>
        )}
        <nav aria-label="Paginação de produtos" className="oa-pagination">
          {data.page > 1 ? (
            <Link to={pageUrl(data.page - 1)}>← Página anterior</Link>
          ) : (
            <span>Primeira página</span>
          )}
          {data.hasNext ? (
            <Link to={pageUrl(data.page + 1)}>Próxima página →</Link>
          ) : (
            <span>Fim dos produtos</span>
          )}
        </nav>
      </Card>
    </main>
  );
}
