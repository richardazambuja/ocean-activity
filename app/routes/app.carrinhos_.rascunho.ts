import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { draftOnlineAdmin } from "../cart/draft-auth.server";
import { CartDraftService } from "../cart/draft-service.server";
import { createDraftAction } from "../cart/draft-handler.server";
export async function loader() {
  return new Response("Use POST", { status: 405 });
}
export const action = createDraftAction({
  authenticateAdmin: authenticate.admin,
  onlineAdmin: draftOnlineAdmin,
  service: new CartDraftService(prisma),
});
