import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { CartStore } from "./store.server";
import { createCartProxy } from "./handler.server";
import { CartControls } from "./control.server";
import { startCartMaintenance } from "./maintenance.server";
const store = new CartStore(prisma);
startCartMaintenance(store, new CartControls(prisma));
export const cartProxy = createCartProxy({
  authenticateProxy: authenticate.public.appProxy,
  store,
  controls: new CartControls(prisma),
});
