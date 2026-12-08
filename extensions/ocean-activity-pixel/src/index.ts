import { register } from "@shopify/web-pixels-extension";

register(({ analytics, browser, settings, init }) => {
  const endpointUrl = settings.endpointUrl;
  const customerId = init.data.customer?.id;
  const hasCustomerId =
    typeof customerId === "string" && /^\d{1,20}$/.test(customerId);

  // Ocean Activity: fila de eventos v1
  // Registra os listeners imediatamente e espera apenas a disponibilidade
  // de uma credencial válida. A página NÃO é bloqueada.
  const grantStorageKey = "ocean_activity_grant";
  const maxWaitMs = 12000;
  const retryEveryMs = 150;
  const maxPending = 50;

  type ActivityPayload = {
    eventId: string;
    eventName: string;
    timestamp: string;
    clientId: string;
    pageUrl: string;
    productId?: string;
    quantity?: number;
  };

  const pendingEvents: ActivityPayload[] = [];
  let draining = false;
  let wakeup: (() => void) | null = null;

  async function readValidGrant(): Promise<string | undefined> {
    if (!hasCustomerId) return undefined;

    try {
      const raw = await browser.sessionStorage.getItem(grantStorageKey);
      if (!raw) return undefined;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return undefined;
      const value = parsed as Record<string, unknown>;
      if (
        typeof value.grant === "string" &&
        /^[A-Za-z0-9_-]{43}$/.test(value.grant) &&
        typeof value.expiresAt === "string" &&
        Number.isFinite(Date.parse(value.expiresAt)) &&
        Date.parse(value.expiresAt) > Date.now() + 5000
      ) {
        return value.grant;
      }
    } catch {
      // Um valor inválido ou indisponível não comprova identidade.
    }
    return undefined;
  }

  async function waitForGrant(): Promise<string | undefined> {
    const deadline = Date.now() + maxWaitMs;
    do {
      const grant = await readValidGrant();
      if (grant) return grant;
      if (Date.now() >= deadline) return undefined;
      // A sinalização do App Embed acorda a fila imediatamente.
      // A consulta periódica continua como recuperação, pois eventos
      // personalizados podem não chegar ou serem enviados antes do Pixel.
      await new Promise<void>((resolve) => {
        let active = true;
        const wake = () => {
          if (!active) return;
          active = false;
          clearTimeout(timer);
          if (wakeup === wake) wakeup = null;
          resolve();
        };
        const timer = setTimeout(wake, retryEveryMs);
        wakeup = wake;
      });
    } while (true);
  }

  async function postEvent(
    payload: ActivityPayload,
    identityGrant: string | undefined,
  ): Promise<void> {
    if (
      typeof endpointUrl !== "string" ||
      !endpointUrl.startsWith("https://")
    ) {
      console.warn("[Ocean Activity] Endpoint não configurado");
      return;
    }

    try {
      const response = await fetch(endpointUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          ...(hasCustomerId ? { customerId } : {}),
          ...(identityGrant ? { identityGrant } : {}),
        }),
        keepalive: true,
      });

      if (response.status === 202) {
        const result: unknown = await response.json();
        const data = result && typeof result === "object"
          ? (result as Record<string, unknown>)
          : {};
        console.info("[Ocean Activity] API:", response.status, {
          identityVerified: data.identityVerified === true,
          evento: payload.eventName,
        });
      } else {
        console.warn("[Ocean Activity] API:", response.status, {
          evento: payload.eventName,
        });
      }
    } catch (error) {
      console.error("[Ocean Activity] Falha no envio:", error);
    }
  }

  async function drainQueue(): Promise<void> {
    if (draining || pendingEvents.length === 0) return;
    draining = true;
    try {
      // Uma única leitura/pesquisa de grant atende todos os eventos
      // capturados durante a preparação da identidade nesta página.
      const grant = await waitForGrant();
      const batch = pendingEvents.splice(0, pendingEvents.length);
      // Cada eventId/timestamp original é preservado na API.
      await Promise.allSettled(
        batch.map((event) => postEvent(event, grant)),
      );
    } finally {
      draining = false;
      if (pendingEvents.length > 0) void drainQueue();
    }
  }

  // Aviso público SEM grant, customerId ou qualquer outro segredo.
  // Jamais considerar o evento personalizado como prova de identidade.
  analytics.subscribe("ocean_activity:identity_ready", () => {
    if (wakeup) wakeup();
  });

  function queueEvent(payload: ActivityPayload): void {
    // Visitantes não identificados no init não devem receber grant antigo.
    if (!hasCustomerId) {
      void postEvent(payload, undefined);
      return;
    }

    if (pendingEvents.length >= maxPending) {
      // Limite de memória; o evento excedente não ganha identidade presumida.
      const oldest = pendingEvents.shift();
      if (oldest) void postEvent(oldest, undefined);
    }
    pendingEvents.push(payload);
    void drainQueue();
  }

  analytics.subscribe("page_viewed", (event) => {
    queueEvent({
      eventId: event.id,
      eventName: event.name,
      timestamp: event.timestamp,
      clientId: event.clientId,
      pageUrl: event.context.document.location.href,
    });
  });

  analytics.subscribe("product_viewed", (event) => {
    queueEvent({
      eventId: event.id,
      eventName: event.name,
      timestamp: event.timestamp,
      clientId: event.clientId,
      pageUrl: event.context.document.location.href,
      productId: event.data.productVariant.product.id ?? undefined,
    });
  });

  analytics.subscribe("product_added_to_cart", (event) => {
    queueEvent({
      eventId: event.id,
      eventName: event.name,
      timestamp: event.timestamp,
      clientId: event.clientId,
      pageUrl: event.context.document.location.href,
      productId: event.data.cartLine?.merchandise.product.id ?? undefined,
      quantity: event.data.cartLine?.quantity,
    });
  });
});
