import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin, session } = await authenticate.admin(request);

  const events = await prisma.activityEvent.findMany({
    where: {
      shop: session.shop,
      eventName: { not: "authenticated_proxy_request" },
    },
    orderBy: {
      occurredAt: "desc",
    },
    take: 100,
  });

  const verifiedIds = [
    ...new Set(
      events
        .filter(
          (event) =>
            event.customerIdVerified &&
            typeof event.customerId === "string" &&
            /^\d+$/.test(event.customerId),
        )
        .map((event) => event.customerId as string),
    ),
  ];

  const customerNames = new Map<string, string>();

  if (verifiedIds.length > 0) {
    try {
      const response = await admin.graphql(
        `#graphql
        query OceanCustomerNames($ids: [ID!]!) {
          nodes(ids: $ids) {
            id
            ... on Customer {
              firstName
              lastName
            }
          }
        }`,
        {
          variables: {
            ids: verifiedIds.map((id) => `gid://shopify/Customer/${id}`),
          },
        },
      );

      const result = (await response.json()) as {
        data?: {
          nodes?: Array<{
            id: string;
            firstName?: string | null;
            lastName?: string | null;
          } | null>;
        };
        errors?: Array<{ message: string }>;
      };

      if (result.errors?.length) {
        throw new Error("GraphQL retornou erros");
      }

      for (const customer of result.data?.nodes ?? []) {
        if (!customer?.id?.startsWith("gid://shopify/Customer/")) {
          continue;
        }

        const name = [customer.firstName, customer.lastName]
          .filter(
            (part): part is string =>
              typeof part === "string" && part.trim().length > 0,
          )
          .map((part) => part.trim())
          .join(" ");

        if (name) {
          customerNames.set(
            customer.id.replace("gid://shopify/Customer/", ""),
            name,
          );
        }
      }
    } catch {
      console.warn("[Ocean Activity] Nomes indisponíveis na Shopify");
    }
  }
  // Resolver títulos/imagens no servidor. O navegador nunca recebe o token Admin.
  const oceanProductIds = [
    ...new Set(
      events
        .filter(
          (event) =>
            event.eventName === "product_viewed" ||
            event.eventName === "product_added_to_cart",
        )
        .map((event) => event.productId)
        .filter(
          (id): id is string =>
            typeof id === "string" &&
            (/^\d+$/.test(id) || /^gid:\/\/shopify\/Product\/\d+$/.test(id)),
        )
        .map((id) =>
          id.startsWith("gid://shopify/Product/")
            ? id
            : `gid://shopify/Product/${id}`,
        ),
    ),
  ];
  const oceanProductMap = new Map<
    string,
    { title: string; imageUrl: string | null }
  >();
  if (oceanProductIds.length > 0) {
    try {
      const response = await admin.graphql(
        `#graphql
        query OceanActivityProductDetails($ids: [ID!]!) {
          nodes(ids: $ids) {
            id
            ... on Product {
              title
              featuredMedia {
                preview { image { url } }
              }
              featuredImage { url }
            }
          }
        }`,
        { variables: { ids: oceanProductIds.slice(0, 100) } },
      );
      const result = (await response.json()) as {
        data?: {
          nodes?: Array<{
            id: string;
            title?: string | null;
            featuredMedia?: {
              preview?: { image?: { url?: string | null } | null } | null;
            } | null;
            featuredImage?: { url?: string | null } | null;
          } | null>;
        };
        errors?: Array<{ message: string }>;
      };
      if (result.errors?.length) {
        console.warn(
          "[Ocean Activity] Produtos não disponíveis na API Shopify",
        );
      } else {
        for (const product of result.data?.nodes ?? []) {
          if (product?.id && typeof product.title === "string") {
            const info = {
              title: product.title,
              imageUrl:
                product.featuredImage?.url ??
                product.featuredMedia?.preview?.image?.url ??
                null,
            };
            oceanProductMap.set(product.id, info);
            oceanProductMap.set(
              product.id.replace("gid://shopify/Product/", ""),
              info,
            );
          }
        }
      }
    } catch (error) {
      console.warn(
        "[Ocean Activity] Falha ao consultar produtos, usando caminhos originais",
      );
    }
  }

  return events.map((event) => ({
    productTitle: event.productId
      ? (oceanProductMap.get(event.productId)?.title ?? null)
      : null,
    productImageUrl: event.productId
      ? (oceanProductMap.get(event.productId)?.imageUrl ?? null)
      : null,
    verifiedCustomerId:
      event.customerIdVerified && event.customerId ? event.customerId : null,
    id: event.eventId,
    customer:
      event.customerIdVerified && event.customerId
        ? (customerNames.get(event.customerId) ??
          `Cliente Shopify #${event.customerId}`)
        : "Não identificado",
    email: "—",
    event: event.eventName,
    detail: event.pageUrl ?? "Sem detalhes",
    date: event.occurredAt.toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    }),
    time: event.occurredAt.toLocaleTimeString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    }),
    quantity: event.quantity ?? undefined,
    value: "-",
  }));
}
