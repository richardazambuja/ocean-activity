export const authenticate = {
  admin: async () => ({
    redirect: (location: string) =>
      new Response(null, { status: 303, headers: { Location: location } }),
    session: { shop: "ocean-activity-dev.myshopify.com" },
    admin: {
      graphql: async (
        _query: string,
        options: {
          variables: {
            ids?: string[];
            productIds?: string[];
            customerId?: string;
          };
        },
      ) =>
        new Response(
          JSON.stringify({
            data: {
              customer: {
                firstName: "Cliente",
                lastName: "Regressão",
                companyContactProfiles: [],
              },
              nodes: (
                options.variables.ids ||
                options.variables.productIds ||
                []
              ).map((id) => ({
                id,
                firstName: "Cliente",
                lastName: "Regressão",
                title: "Produto de regressão",
                featuredImage: { url: "https://cdn.shopify.com/test.png" },
                companyContactProfiles: [],
              })),
            },
          }),
        ),
    },
  }),
};
