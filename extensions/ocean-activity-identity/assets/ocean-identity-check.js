(() => {
  const storageKey = "ocean_activity_grant";
  const proxyUrl = "/apps/ocean-activity";
  const renewBeforeMs = 30000;
  let checking = false;
  let nextCheckTimer = null;
  let privacyUnavailableChecks = 0;
  let lastActivityAt = Date.now();

  function scheduleNextCheck(delayMs) {
    if (nextCheckTimer !== null) window.clearTimeout(nextCheckTimer);
    nextCheckTimer = window.setTimeout(() => {
      nextCheckTimer = null;
      // Mesmo sem cliques, renovar enquanto a aba estiver visível.
      // Uma aba oculta reativa a verificação quando voltar ao foco.
      if (document.hidden) return;
      void checkCustomerIdentity();
    }, Math.max(1000, delayMs));
  }

  function clearGrant() {
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch (error) {
      console.warn("[Ocean Activity] Armazenamento indisponível:", error);
    }
  }

  function readGrant() {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (
        typeof value?.grant !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(value.grant) ||
        typeof value?.expiresAt !== "string"
      ) return null;
      const expiresAt = Date.parse(value.expiresAt);
      if (!Number.isFinite(expiresAt)) return null;
      return { expiresAt };
    } catch {
      return null;
    }
  }

  function analyticsPermission() {
    const privacy = window.Shopify?.customerPrivacy;
    if (typeof privacy?.analyticsProcessingAllowed !== "function") return null;
    try {
      return privacy.analyticsProcessingAllowed() === true;
    } catch {
      return null;
    }
  }

  // Apenas notificação: nunca publicar o token no barramento de eventos.
  function notifyPixel() {
    try {
      const analytics = window.Shopify?.analytics;
      if (typeof analytics?.publish === "function") {
        void Promise.resolve(
          analytics.publish("ocean_activity:identity_ready", {}),
        ).catch(() => {});
      }
    } catch {
      // O Pixel também verifica o armazenamento periodicamente.
    }
  }

  async function checkCustomerIdentity() {
    const allowed = analyticsPermission();
    if (allowed === false) {
      clearGrant();
      if (nextCheckTimer !== null) window.clearTimeout(nextCheckTimer);
      nextCheckTimer = null;
      console.info("[Ocean Activity] Analytics não permitido; credencial descartada");
      return;
    }
    if (allowed === null) {
      privacyUnavailableChecks += 1;
      if (privacyUnavailableChecks <= 12) {
        scheduleNextCheck(1000);
      } else {
        console.warn("[Ocean Activity] API de privacidade indisponível; autenticação suspensa");
      }
      return;
    }
    privacyUnavailableChecks = 0;
    if (checking) return;
    checking = true;

    try {
      // GET é autenticado pela assinatura do App Proxy e informa se existe login.
      const response = await fetch(proxyUrl, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`App Proxy GET HTTP ${response.status}`);
      const identity = await response.json();
      if (identity.success !== true) throw new Error("App Proxy GET inválido");

      console.info("[Ocean Activity] App Embed:", {
        proxyConnected: true,
        authenticatedCustomer: identity.authenticatedCustomer === true,
      });

      if (identity.authenticatedCustomer !== true) {
        clearGrant();
        return;
      }

      // Reaproveita o grant válido, evitando POST em toda navegação.
      const current = readGrant();
      if (current && current.expiresAt > Date.now() + renewBeforeMs) {
        scheduleNextCheck(current.expiresAt - Date.now() - renewBeforeMs);
        notifyPixel();
        console.info("[Ocean Activity] Ponte de identidade:", {
          grantReady: true,
          reutilizada: true,
        });
        return;
      }
      // Não apagar antecipadamente um grant ainda válido: se a
      // renovação falhar, o Web Pixel pode usá-lo até expirar.
      const registration = await fetch(proxyUrl, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!registration.ok) {
        throw new Error(`App Proxy POST HTTP ${registration.status}`);
      }
      const result = await registration.json();
      const expiresAt = Date.parse(result.expiresAt);
      if (
        result.success !== true ||
        typeof result.grant !== "string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(result.grant) ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= Date.now() + renewBeforeMs
      ) throw new Error("Credencial temporária inválida");

      // Não exibir o valor secreto no Console.
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({ grant: result.grant, expiresAt: result.expiresAt }),
      );
      notifyPixel();
      console.info("[Ocean Activity] Ponte de identidade:", {
        grantReady: true,
        renovacaoProgramada: true,
      });
      console.info("[Ocean Activity] Registro autenticado:", {
        success: true,
        identityLinkedToEvents: result.identityLinkedToEvents === true,
      });
      scheduleNextCheck(expiresAt - Date.now() - renewBeforeMs);
    } catch (error) {
      console.error("[Ocean Activity] Falha na identificação:", error);
      // Tenta recuperar erros transitórios sem gerar múltiplos POSTs simultâneos.
      scheduleNextCheck(15000);
    } finally {
      checking = false;
    }
  }

  function initialize(retries = 0) {
    if (typeof window.Shopify?.loadFeatures !== "function") {
      if (retries < 20) {
        window.setTimeout(() => initialize(retries + 1), 500);
      } else {
        console.warn("[Ocean Activity] Shopify.loadFeatures indisponível");
      }
      return;
    }

    window.Shopify.loadFeatures(
      [{ name: "consent-tracking-api", version: "0.2" }],
      (error) => {
        if (error) {
          console.error("[Ocean Activity] Erro ao carregar privacidade:", error);
          // Uma falha inicial não pode interromper a identificação pelo resto da página.
          if (retries < 5) {
            window.setTimeout(() => initialize(retries + 1), 2000);
          }
          return;
        }
        document.addEventListener("visitorConsentCollected", () => {
          void checkCustomerIdentity();
        });
        const onActivity = () => {
          lastActivityAt = Date.now();
          const current = readGrant();
          if (!current || current.expiresAt <= Date.now() + renewBeforeMs) {
            void checkCustomerIdentity();
          }
        };
        document.addEventListener("pointerdown", onActivity, { passive: true });
        document.addEventListener("keydown", onActivity);
        document.addEventListener("visibilitychange", () => {
          if (!document.hidden) void checkCustomerIdentity();
        });
        void checkCustomerIdentity();
      },
    );
  }

  // Recuperação leve: um timer de renovação pode parar durante a inatividade,
  // ou um clique pode iniciar uma navegação antes da resposta do App Proxy.
  // A cada 10s, somente se a página estiver visível e houver atividade recente,
  // tenta recompor a ponte. Nunca consulta o Proxy quando analytics é negado.
  let lastRecoveryAttemptAt = 0;
  function recoverIdentityIfNeeded() {
    if (document.hidden || checking) return;
    // Um timer de tentativa/renovação pendente é responsável pelo próximo
    // acesso ao Proxy: evita chamadas em paralelo e tempestade de retries.
    if (nextCheckTimer !== null) return;
    if (analyticsPermission() !== true) return;
    const current = readGrant();
    if (current && current.expiresAt > Date.now() + renewBeforeMs) return;
    if (Date.now() - lastRecoveryAttemptAt < 10000) return;
    lastRecoveryAttemptAt = Date.now();
    console.info("[Ocean Activity] Recuperação de identidade: tentando renovar credencial");
    void checkCustomerIdentity();
  }

  window.setInterval(recoverIdentityIfNeeded, 10000);
  window.addEventListener("pageshow", () => {
    lastActivityAt = Date.now();
    recoverIdentityIfNeeded();
  });
  window.addEventListener("focus", () => {
    lastActivityAt = Date.now();
    recoverIdentityIfNeeded();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initialize(), {
      once: true,
    });
  } else {
    initialize();
  }
})();
