/* global globalThis */
export function cartLines(cart) {
  return (cart.items || []).map((item) => ({
    variantId: String(item.variant_id || item.id),
    quantity: item.quantity,
    properties: Object.fromEntries(
      Object.entries(item.properties || {})
        .filter(([, value]) => value != null)
        .map(([name, value]) => [name, String(value)]),
    ),
    sellingPlan: item.selling_plan_allocation?.selling_plan?.id
      ? String(item.selling_plan_allocation.selling_plan.id)
      : null,
  }));
}
export function key(line) {
  return JSON.stringify([
    String(line.variantId),
    Object.entries(line.properties || {}).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
    line.sellingPlan == null ? null : String(line.sellingPlan),
  ]);
}
export function fingerprint(lines) {
  const map = new Map();
  for (const line of lines)
    map.set(key(line), (map.get(key(line)) || 0) + line.quantity);
  return JSON.stringify([...map].sort(([a], [b]) => a.localeCompare(b)));
}
export async function cartDigest(lines) {
  const map = new Map();
  for (const line of lines) {
    const normalized = {
      variantId: String(line.variantId),
      quantity: line.quantity,
      properties: Object.fromEntries(
        Object.entries(line.properties || {}).sort(([a], [b]) =>
          a.localeCompare(b),
        ),
      ),
      sellingPlan: line.sellingPlan == null ? null : String(line.sellingPlan),
    };
    const previous = map.get(key(normalized));
    if (previous) previous.quantity += normalized.quantity;
    else map.set(key(normalized), normalized);
  }
  const bytes = new TextEncoder().encode(
    JSON.stringify(
      [...map].sort(([a], [b]) => a.localeCompare(b)).map(([, line]) => line),
    ),
  );
  return [
    ...new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes)),
  ]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export function createCartController({
  fetcher,
  storage,
  customerId,
  companyId,
  companyLocationId,
  status = () => {},
  root = "/",
  proxyPath = "/apps/ocean-activity",
}) {
  const owner = [companyId, companyLocationId, customerId].join(":");
  const storageKey = "ocean:cart-owner:v2";
  let running = false,
    stopped = false,
    pending = 0,
    epoch = 0,
    rerun = false,
    dirty = false,
    version = null,
    savedHash = null,
    lastLocalHash = null,
    uncertain = false;
  const load = () => {
    try {
      return JSON.parse(storage.getItem(storageKey) || "null");
    } catch {
      return null;
    }
  };
  dirty = load()?.owner === owner && load()?.dirty === true;
  const markDirty = () => {
    dirty = true;
    try {
      storage.setItem(
        storageKey,
        JSON.stringify({ ...load(), owner, dirty: true }),
      );
    } catch {
      /* Browser storage is optional. */
    }
  };
  const remember = (digest) => {
    try {
      storage.setItem(storageKey, JSON.stringify({ owner, hash: digest }));
    } catch {
      /* Saving works without browser storage. */
    }
  };
  async function json(url, options) {
    const response = await fetcher(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
    });
    const body = await response.json();
    if (!response.ok) {
      const error = new Error(body.error || "Salvamento indisponível");
      error.status = response.status;
      throw error;
    }
    return body;
  }
  async function api(body) {
    const data = await json(proxyPath + "?resource=cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, companyId, companyLocationId }),
    });
    if (
      data.customerId !== customerId ||
      data.companyId !== companyId ||
      data.companyLocationId !== companyLocationId
    ) {
      stopped = true;
      throw new Error("A conta ou empresa mudou. Atualize a página.");
    }
    return data;
  }
  async function sync(choice) {
    if (stopped) return;
    if (running || pending) {
      rerun = true;
      return;
    }
    running = true;
    const startedEpoch = epoch;
    try {
      const local = await json(root + "cart.js");
      const digest = await cartDigest(cartLines(local));
      if (pending || startedEpoch !== epoch) {
        rerun = true;
        return;
      }
      const meta = load();
      if (
        choice !== "local" &&
        meta &&
        meta.owner !== owner &&
        !dirty &&
        local.items.length
      ) {
        status(
          "A empresa ou o comprador mudou. Confirme os itens antes de vinculá-los à nova conta.",
          ["local"],
        );
        return;
      }
      if (
        lastLocalHash === digest &&
        !dirty &&
        !uncertain &&
        choice !== "local"
      )
        return;
      if (version === null || uncertain || choice === "local") {
        const remote = await api({ operation: "read" });
        version = remote.version;
        savedHash = remote.contentHash;
      }
      if (stopped || pending || startedEpoch !== epoch) {
        rerun = true;
        return;
      }
      if (digest === savedHash) {
        remember(digest);
        lastLocalHash = digest;
        dirty = false;
        uncertain = false;
        return;
      }
      if (
        choice !== "local" &&
        !uncertain &&
        (lastLocalHash === digest ||
          (meta?.owner === owner && meta.hash === digest))
      ) {
        dirty = false;
        remember(digest);
        lastLocalHash = digest;
        return;
      }
      const observedChange =
        dirty || (meta?.owner === owner && meta.hash && meta.hash !== digest);
      if (!observedChange && choice !== "local") {
        remember(digest);
        lastLocalHash = digest;
        return;
      }
      // Returning with an empty native cart does not erase the saved commercial snapshot.
      if (!local.items.length && !dirty) {
        remember(digest);
        lastLocalHash = digest;
        status(
          "Seu carrinho salvo continua disponível para a equipe comercial.",
        );
        return;
      }
      if (uncertain && choice !== "local") {
        status(
          "O carrinho salvo mudou. Confirme os itens deste navegador antes de atualizar o registro.",
          ["local"],
        );
        return;
      }
      const result = await api({
        operation: "write",
        baseVersion: version,
        mutationId: globalThis.crypto.randomUUID(),
        currency: local.currency || "BRL",
        items: cartLines(local),
      });
      version = result.version;
      savedHash = result.contentHash;
      remember(digest);
      lastLocalHash = digest;
      uncertain = false;
      if (startedEpoch === epoch) dirty = false;
      else rerun = true;
      status(
        local.items.length
          ? "Carrinho salvo para a equipe comercial."
          : "Carrinho atualizado.",
      );
    } catch (error) {
      if (error.status === 409) {
        uncertain = true;
        version = null;
        status(
          "O carrinho salvo mudou. Confirme os itens deste navegador antes de atualizar o registro.",
          ["local"],
        );
      } else
        status(
          error.status === 503
            ? "Salvamento temporariamente indisponível. Seu carrinho continua na Shopify."
            : error.message,
        );
    } finally {
      running = false;
      if (rerun && !stopped && !pending) {
        rerun = false;
        queueMicrotask(() => sync());
      }
    }
  }
  return {
    sync,
    stop() {
      stopped = true;
    },
    beginMutation() {
      pending++;
      epoch++;
      markDirty();
    },
    endMutation() {
      pending = Math.max(0, pending - 1);
    },
    notifyMutation() {
      epoch++;
      markDirty();
    },
    get busy() {
      return running;
    },
  };
}

if (typeof document !== "undefined") {
  const mount = document.getElementById("ocean-persistent-cart");
  if (mount?.dataset.customerId && !window.__oceanPersistentCart) {
    window.__oceanPersistentCart = true;
    const nativeFetch = window.fetch.bind(window);
    const panel = document.createElement("aside");
    panel.setAttribute("aria-live", "polite");
    panel.setAttribute("aria-label", "Persistência do carrinho");
    Object.assign(panel.style, {
      position: "fixed",
      bottom: "12px",
      right: "12px",
      maxWidth: "360px",
      padding: "12px",
      border: "1px solid #c7d8ea",
      borderRadius: "8px",
      background: "#fff",
      color: "#202020",
      zIndex: "100",
      font: "14px Arial",
    });
    panel.hidden = true;
    mount.append(panel);
    const controller = createCartController({
      fetcher: nativeFetch,
      storage: window.sessionStorage,
      customerId: mount.dataset.customerId,
      root: window.Shopify?.routes?.root || "/",
      proxyPath: mount.dataset.proxyPath,
      companyId: mount.dataset.companyId,
      companyLocationId: mount.dataset.companyLocationId,
      status(message, choices = []) {
        panel.hidden = false;
        panel.replaceChildren(document.createTextNode(message));
        for (const value of choices) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Salvar carrinho deste navegador";
          button.style.margin = "8px 6px 0 0";
          button.addEventListener("click", () => controller.sync(value));
          panel.append(button);
        }
      },
    });
    const isCartMutation = (url, method) => {
      try {
        const parsed = new URL(url, location.href);
        return (
          parsed.origin === location.origin &&
          method !== "GET" &&
          /\/cart\/(add|change|update|clear)(\.js)?$/.test(parsed.pathname)
        );
      } catch {
        return false;
      }
    };
    let syncTimer;
    const scheduleSync = () => {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => controller.sync(), 200);
    };
    window.fetch = async function (input, options) {
      const mutation = isCartMutation(
        typeof input === "string" || input instanceof URL ? input : input.url,
        (options?.method || input?.method || "GET").toUpperCase(),
      );
      if (mutation) controller.beginMutation();
      try {
        return await nativeFetch(input, options);
      } finally {
        if (mutation) {
          controller.endMutation();
          scheduleSync();
        }
      }
    };
    const open = XMLHttpRequest.prototype.open,
      send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, ...args) {
      this.__oceanCartMutation = isCartMutation(url, method.toUpperCase());
      return open.call(this, method, url, ...args);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      if (this.__oceanCartMutation) {
        controller.beginMutation();
        this.addEventListener(
          "loadend",
          () => {
            controller.endMutation();
            scheduleSync();
          },
          { once: true },
        );
      }
      return send.apply(this, args);
    };
    for (const event of ["online", "pageshow", "focus"])
      window.addEventListener(event, scheduleSync);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleSync();
    });
    // Never delay checkout, submit, or the external authorization application's events.
    document.addEventListener(
      "submit",
      (event) => {
        if (event.target?.action?.includes("/account/logout"))
          controller.stop();
        else if (
          event.target?.action &&
          /\/cart(?:\/(?:add|change|update|clear)(?:\.js)?)?\/?$/.test(
            new URL(event.target.action, location.href).pathname,
          )
        )
          controller.notifyMutation();
      },
      true,
    );
    document.addEventListener(
      "click",
      (event) => {
        if (event.target.closest?.('a[href*="/account/logout"]'))
          controller.stop();
      },
      true,
    );
    scheduleSync();
  }
}
