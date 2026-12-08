// Shopify Admin API 2026-07. Variant IDs and native B2B purchasing context only.
export const DRAFT_CONTEXT_QUERY = `#graphql
query OceanDraftContext($customer: ID!, $location: ID!, $locationQuery: String!) {
  customer(id: $customer) {
    id displayName
    companyContactProfiles {
      id company { id name }
      roleAssignments(first: 250, query: $locationQuery) {
        nodes { companyLocation { id } }
      }
    }
  }
  companyLocation(id: $location) {
    id name company { id }
    billingAddress { address1 address2 city countryCode firstName lastName phone zip zoneCode companyName }
    shippingAddress { address1 address2 city countryCode firstName lastName phone zip zoneCode companyName }
  }
}`;
export const DRAFT_VARIANTS_QUERY = `#graphql
query OceanDraftVariants($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on ProductVariant {
      id title sku availableForSale inventoryQuantity inventoryPolicy
      inventoryItem { tracked }
      product { id title status }
    }
  }
}`;
const purchasing = `purchasingEntity { ... on PurchasingCompany { company { id } location { id } contact { id } } }`;
export const DRAFT_CALCULATE = `#graphql
mutation OceanDraftCalculate($input: DraftOrderInput!) {
  draftOrderCalculate(input: $input) {
    calculatedDraftOrder {
      ${purchasing}
      totalPriceSet { presentmentMoney { amount currencyCode } }
      totalDiscountsSet { presentmentMoney { amount currencyCode } }
      lineItems { uuid quantity variant { id } originalUnitPriceSet { presentmentMoney { amount currencyCode } } }
      alerts { title severity }
      warnings { message }
    }
    userErrors { field message }
  }
}`;
const resultFields = `id name ${purchasing} customAttributes { key value }
  totalPriceSet { presentmentMoney { amount currencyCode } }`;
export const DRAFT_CREATE = `#graphql
mutation OceanCartDraftCreate($input: DraftOrderInput!) {
  draftOrderCreate(input: $input) {
    draftOrder { ${resultFields} }
    userErrors { field message }
  }
}`;
export const DRAFT_FIND = `#graphql
query OceanCartDraftFind($query: String!) {
  draftOrders(first: 2, query: $query) { nodes { ${resultFields} } }
}`;
