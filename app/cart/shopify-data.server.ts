import { CartError, originForSku, type CartLine } from "./domain";

type Admin = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown> },
  ) => Promise<Response>;
};
export const VARIANTS_QUERY = `#graphql
query OceanCartVariants($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on ProductVariant {
      id title sku price media(first: 1) { nodes { preview { image { url } } } }
      product { title status featuredMedia { preview { image { url } } } }
    }
  }
}`;
export const CUSTOMER_QUERY = `#graphql
query OceanCartCustomer($id: ID!, $locationQuery: String) {
  customer(id: $id) {
    displayName
    companyContactProfiles {
      company { id name }
      roleAssignments(first: 250, query: $locationQuery) {
        nodes { companyLocation { id name } }
        pageInfo { hasNextPage }
      }
    }
  }
}`;
export type B2BContext = {
  companyId: string;
  companyName: string;
  companyLocationId: string;
  companyLocationName: string;
  customerName: string;
};
type Profile = {
  company?: { id: string; name: string };
  roleAssignments?: {
    nodes?: Array<{ companyLocation?: { id: string; name: string } }>;
    pageInfo?: { hasNextPage: boolean };
  };
};
export function companyContexts(customer: {
  displayName?: string;
  companyContactProfiles?: Profile[];
}) {
  const contexts: B2BContext[] = [];
  for (const profile of customer.companyContactProfiles ?? []) {
    if (!profile.company?.id?.startsWith("gid://shopify/Company/")) continue;
    for (const role of profile.roleAssignments?.nodes ?? []) {
      if (
        !role.companyLocation?.id?.startsWith("gid://shopify/CompanyLocation/")
      )
        continue;
      const context = {
        customerName: customer.displayName ?? "",
        companyId: profile.company.id.split("/").pop()!,
        companyName: profile.company.name,
        companyLocationId: role.companyLocation.id.split("/").pop()!,
        companyLocationName: role.companyLocation.name,
      };
      if (
        !contexts.some(
          (c) =>
            c.companyId === context.companyId &&
            c.companyLocationId === context.companyLocationId,
        )
      )
        contexts.push(context);
    }
  }
  return contexts;
}
export async function customerProfile(
  admin: Admin,
  customerId: string,
  selectedLocationId?: string,
) {
  const response = await admin.graphql(CUSTOMER_QUERY, {
    variables: {
      id: `gid://shopify/Customer/${customerId}`,
      locationQuery: selectedLocationId
        ? `company_location_id:${selectedLocationId}`
        : null,
    },
  });
  const result = await response.json();
  if (!response.ok || result.errors?.length)
    throw new CartError(503, "Não foi possível verificar o vínculo B2B");
  if (!result.data?.customer)
    throw new CartError(404, "Comprador não encontrado na Shopify");
  return result.data.customer as {
    displayName?: string;
    companyContactProfiles?: Profile[];
  };
}
export async function requireB2BContext(
  admin: Admin,
  customerId: string,
  companyId: unknown,
  locationId: unknown,
) {
  if (
    typeof locationId !== "string" ||
    !/^\d{1,20}$/.test(locationId) ||
    typeof companyId !== "string" ||
    !/^\d{1,20}$/.test(companyId)
  )
    throw new CartError(403, "Selecione uma empresa e um local B2B válidos");
  const contexts = companyContexts(
    await customerProfile(admin, customerId, locationId),
  );
  const context = contexts.find(
    (c) => c.companyId === companyId && c.companyLocationId === locationId,
  );
  if (!context)
    throw new CartError(
      403,
      "Empresa ou local B2B não autorizado para este comprador",
    );
  return context;
}
export async function enrichLines(admin: Admin, lines: CartLine[]) {
  const ids = [...new Set(lines.map((x) => x.variantId))];
  const variants = new Map<
    string,
    {
      title: string;
      variant: string;
      sku: string;
      price: number;
      image: string | null;
      origin: string;
    }
  >();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const response = await admin.graphql(VARIANTS_QUERY, {
      variables: {
        ids: ids
          .slice(offset, offset + 100)
          .map((id) => `gid://shopify/ProductVariant/${id}`),
      },
    });
    const result = await response.json();
    if (result.errors?.length || !Array.isArray(result.data?.nodes))
      throw new CartError(503, "Produtos indisponíveis");
    for (const node of result.data.nodes) {
      if (!node?.id || node.product?.status !== "ACTIVE") continue;
      variants.set(node.id.split("/").pop(), {
        title: node.product.title,
        variant: node.title,
        sku: node.sku ?? "",
        price: Math.round(Number(node.price) * 100),
        image:
          node.media?.nodes?.[0]?.preview?.image?.url ??
          node.product.featuredMedia?.preview?.image?.url ??
          null,
        origin: originForSku(node.sku ?? ""),
      });
    }
  }
  return lines.map((line) => {
    const variant = variants.get(line.variantId);
    if (!variant) throw new CartError(422, "Variante removida ou indisponível");
    return { ...line, ...variant };
  });
}
