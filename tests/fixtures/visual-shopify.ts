// Only the isolated preview bundle aliases shopify.server to this module.
// Production authentication and API calls are never bypassed by application code.
export const authenticate = {
  admin: async () => ({
    session: { shop: process.env.OCEAN_PREVIEW_SHOP!, scope: "" },
    admin: {
      graphql: async () =>
        new Response(
          JSON.stringify({
            errors: [
              {
                message:
                  "Shopify indisponível na prévia local sem conexão externa",
              },
            ],
          }),
        ),
    },
  }),
};
