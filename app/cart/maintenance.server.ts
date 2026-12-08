import type { CartControls } from "./control.server";
import type { CartStore } from "./store.server";

declare global {
  // eslint-disable-next-line no-var
  var oceanCartMaintenanceStarted: boolean | undefined;
}

export function startCartMaintenance(
  store: Pick<CartStore, "purge">,
  controls: CartControls,
) {
  if (
    process.env.NODE_ENV !== "production" ||
    !process.env.OCEAN_TARGET_SHOP ||
    globalThis.oceanCartMaintenanceStarted
  )
    return;
  globalThis.oceanCartMaintenanceStarted = true;
  const purge = () =>
    store.purge().catch(() => {
      console.error(
        "[Ocean Cart] Limpeza de carrinhos vencidos indisponível; nova tentativa na próxima hora",
      );
    });
  // Reuse the existing process and Prisma pool. This only cleans expired cart tables.
  const start = setTimeout(() => {
    void purge();
    let minutes = 0;
    const monitor = setInterval(() => {
      void controls
        .inspect(process.env.OCEAN_TARGET_SHOP!)
        .catch(() =>
          console.error("[Ocean Cart] Medição de armazenamento indisponível"),
        );
      if (++minutes % 60 === 0) void purge();
    }, 60000);
    monitor.unref();
  }, 0);
  start.unref();
}
