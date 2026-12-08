# Arquitetura e implementação

[Índice](README.md) · [Configuração](configuracao.md) · [Segurança e dados](seguranca-e-dados.md)

## Componentes e responsabilidades

| Componente                       | Responsabilidade                                                                                                                   | Fonte                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Shopify Admin e App Bridge       | Hospedar o contexto administrativo incorporado e fornecer a sessão do usuário.                                                     | [`app/routes/app.tsx`](../app/routes/app.tsx), [`app/shopify.server.ts`](../app/shopify.server.ts)                         |
| Interface Ocean                  | Navegação com seis destinos, cartões, tabelas, filtros e gráficos SVG calculados sobre os dados disponíveis.                       | [`app/ui/`](../app/ui/), [`app/activity/`](../app/activity/)                                                               |
| Web Pixel                        | Capturar os três eventos de navegação suportados, aguardar a credencial de identidade quando aplicável e enviar eventos por HTTPS. | [`extensions/ocean-activity-pixel/src/index.ts`](../extensions/ocean-activity-pixel/src/index.ts)                          |
| Theme App Extension — identidade | Verificar a identidade via App Proxy, observar a permissão de analytics e disponibilizar o grant efêmero no `sessionStorage`.      | [`ocean-identity-check.js`](../extensions/ocean-activity-identity/assets/ocean-identity-check.js)                          |
| Theme App Extension — carrinhos  | Observar o carrinho nativo e sincronizar alterações autorizadas por empresa/local/comprador.                                       | [`ocean-persistent-cart.js`](../extensions/ocean-activity-identity/assets/ocean-persistent-cart.js)                        |
| Shopify App Proxy                | Acrescentar a identidade assinada da loja/comprador às requisições do storefront; o SDK verifica a assinatura.                     | [`proxy.activity.ts`](../app/routes/proxy.activity.ts), [`handler.server.ts`](../app/cart/handler.server.ts)               |
| Backend React Router             | Validar ingestão, autorização B2B, consultas administrativas, persistência, controles e rascunhos.                                 | [`app/routes/`](../app/routes/), [`app/cart/`](../app/cart/)                                                               |
| Prisma e PostgreSQL              | Persistir sessões, eventos, credenciais de identidade e dados comerciais. SQLite é utilizado na árvore local.                      | [`prisma/schema.prisma`](../prisma/schema.prisma), [`prisma/production/schema.prisma`](../prisma/production/schema.prisma) |
| Railway                          | Executar o aplicativo e o PostgreSQL nos serviços existentes. A manutenção periódica usa o próprio processo do backend.            | [Evidência de publicação](visual-review/production-release.json)                                                           |

Os blocos `star_rating.liquid`, `stars.liquid` e `thumbs-up.png` são remanescentes de exemplo da extensão; não implementam inteligência comercial nem constituem um logo oficial da Ocean.

## Fluxo dos dados

```mermaid
sequenceDiagram
  participant Comprador
  participant Tema as Theme App Extension
  participant Proxy as Shopify App Proxy
  participant Backend
  participant Banco as PostgreSQL
  participant Pixel as Web Pixel
  participant Admin as Equipe no Shopify Admin
  participant API as Shopify Admin API
  Comprador->>Tema: Navegação em contexto autenticado
  Tema->>Proxy: Solicitar identidade
  Proxy->>Backend: Requisição assinada
  Backend->>Banco: Armazenar hash do grant e validade
  Backend-->>Tema: Grant efêmero pela resposta do Proxy
  Tema-->>Pixel: sessionStorage e aviso sem segredo
  Pixel->>Backend: POST /api/activity com evento
  Backend->>Banco: Validar grant e deduplicar eventId
  Comprador->>Tema: Alterar produtos ou quantidades
  Tema->>Proxy: Sincronizar carrinho e contexto selecionado
  Proxy->>Backend: Identidade assinada do comprador
  Backend->>API: Confirmar empresa, local e produtos
  Backend->>Banco: Gravar versão e retenção do carrinho
  Admin->>Backend: Consultar atividades e carrinhos
  Admin->>Backend: Solicitar prévia do rascunho
  Backend->>API: Validar preços B2B, estoque e contexto
  Backend-->>Admin: Apresentar prévia e pendências
  Admin->>Backend: Confirmar explicitamente
  Backend->>API: Criar rascunho com token online individual
  Backend->>Banco: Registrar resultado e referência nativa
```

O grant de analytics e a autorização para persistir carrinhos são mecanismos distintos. O segundo depende da identidade assinada do Proxy e da associação B2B nativa; não utiliza o grant do Pixel como prova de acesso ao carrinho.

A sincronização de carrinhos reage a alterações AJAX e formulários nativos, com debounce de 200 ms. Não implementa polling periódico de carrinhos. A extensão de identidade possui temporizadores próprios de renovação/recuperação; isso não é renovação da retenção comercial.

<a id="stack-e-versoes"></a>

## Stack e versões

Versões resolvidas no `package-lock.json` auditado, salvo indicação contrária:

| Tecnologia                         | Versão / requisito                                               | Observação                                                                        |
| ---------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Node.js                            | `>=22.12`                                                        | `engines.node`; Dockerfile usa a família `node:22-alpine`, sem fixar patch.       |
| React / React DOM                  | `18.3.1`                                                         | Renderização SSR e componentes administrativos.                                   |
| TypeScript                         | `5.9.3`                                                          | Tipos, rotas e regras do backend.                                                 |
| React Router / `@react-router/dev` | `7.18.2`                                                         | Rotas por arquivos, loaders, actions e build.                                     |
| Vite                               | `6.4.4`                                                          | Versão resolvida; a faixa declarada é `^6.3.6`.                                   |
| Prisma / Prisma Client             | `6.19.3`                                                         | A faixa declarada é `^6.16.3`.                                                    |
| Shopify App React Router           | `3.0.2`                                                          | Autenticação e integração incorporada.                                            |
| Shopify App Bridge React           | `4.2.13`                                                         | Contexto do Shopify Admin.                                                        |
| Shopify Session Storage Prisma     | `11.0.1`                                                         | Sessões persistidas pelo adaptador oficial.                                       |
| Shopify API SDK                    | `15.0.1`                                                         | Resolução transitiva utilizada também pelo fluxo online de rascunhos.             |
| Shopify Web Pixels Extension       | `2.18.0`                                                         | A extensão declara `^2.10.0`.                                                     |
| Polaris Types                      | `1.1.0`                                                          | Tipagens presentes; a interface atual usa componentes próprios, CSS e SVG.        |
| ESLint                             | `8.57.1`                                                         | Configuração existente em `.eslintrc.cjs`.                                        |
| SQLite                             | Provider de desenvolvimento                                      | A versão do motor não está fixada separadamente no repositório.                   |
| PostgreSQL                         | Provider de produção                                             | A versão da instância é uma configuração de infraestrutura, não do schema Prisma. |
| Express                            | `4.22.3` no lockfile local; `5.3.0` no pacote publicado auditado | Localmente é transitivo; o servidor de produção e seu lockfile são diferentes.    |

O projeto principal não declara uma versão semântica em `package.json`. Não há base para exibir um número de versão do produto como `v1.0.0`; a versão `1.0.0` do pacote do Pixel é apenas a versão declarada daquele workspace.

## Organização das rotas

| URL                                  | Arquivo                                              | Observação                                                       |
| ------------------------------------ | ---------------------------------------------------- | ---------------------------------------------------------------- |
| `/app`                               | `app/routes/app._index.tsx`                          | Painel; reutiliza a consulta de atividades.                      |
| `/app/atividades`                    | `app/routes/app.atividades.tsx`                      | Histórico e filtros locais do recorte.                           |
| `/app/carrinhos`                     | `app/routes/app.carrinhos.tsx`                       | Lista, filtros, paginação e controle administrativo.             |
| `/app/carrinhos?cart=ID`             | Mesmo arquivo                                        | Detalhes de um carrinho da loja atual e ainda retido.            |
| `/app/clientes`                      | `app/routes/app.clientes.tsx`                        | Lista de compradores com atividade verificada.                   |
| `/app/clientes/:customerId`          | `app/routes/app.clientes_.$customerId.tsx`           | Ficha individual. O `_` evita aninhamento na lista sem `Outlet`. |
| `/app/clientes/:customerId/produtos` | `app/routes/app.clientes_.$customerId_.produtos.tsx` | Lista completa de produtos com interação, paginada.              |
| `/app/rascunhos`                     | `app/routes/app.rascunhos.tsx`                       | Referências locais com resultado `SUCCESS`.                      |
| `/app/configuracoes`                 | `app/routes/app.configuracoes.tsx`                   | Reutiliza o loader de carrinhos e o controle existente.          |

`app.additional.tsx` é uma rota remanescente do template e não integra o menu definitivo. Não existe seção de relatórios no menu atual.

## APIs e integrações

| Método / endpoint                     | Finalidade                                               | Proteção / resultado                                                                                                      |
| ------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/activity`                   | Disponibilidade do endpoint, sem exportar eventos.       | JSON de estado `ready`; não comprova ingestão completa nem autenticação.                                                  |
| `POST /api/activity`                  | Ingestão dos três eventos suportados.                    | Loja configurada, origem permitida, validação do payload e grant opcional validado; sucesso `202`.                        |
| `OPTIONS /api/activity`               | Preflight do Pixel no runtime publicado.                 | Express, antes do React Router; origem/método/cabeçalhos conferidos; sucesso `204`.                                       |
| `GET /proxy/activity`                 | Diagnóstico de identidade do App Proxy.                  | Assinatura validada pelo SDK e loja permitida.                                                                            |
| `POST /proxy/activity`                | Emitir grant de identidade, quando habilitado.           | Proxy autenticado; validade temporal e limite de emissão.                                                                 |
| `POST /proxy/activity?resource=cart`  | Operações `read` e `write` do carrinho.                  | Assinatura, loja, comprador, contexto B2B e controles de salvamento. Não retorna produtos salvos ao storefront.           |
| `POST /app/carrinhos`                 | Pausar/retomar salvamento (`pause` / `resume`).          | Sessão administrativa; retomada depende do backend e do armazenamento.                                                    |
| `POST /app/carrinhos/rascunho`        | Intenções `preview`, `create`, `reconcile`.              | Sessão administrativa e token online individual; não aceita itens arbitrários enviados pelo cliente. `GET` retorna `405`. |
| `GET/POST /app/privacidade-carrinhos` | Consultar/exportar solicitações e registrar sua entrega. | Sessão administrativa e isolamento por loja. Não é uma seção do menu.                                                     |
| `POST /webhooks/cart/privacy`         | Tratar solicitações de dados e redação.                  | Autenticação de webhook pelo SDK; assinatura dos tópicos precisa ser confirmada separadamente.                            |
| `POST /webhooks/app/uninstalled`      | Remover sessões da loja na desinstalação.                | Webhook autenticado. Não significa apagar todo o histórico.                                                               |
| `POST /webhooks/app/scopes_update`    | Atualizar o campo de escopos da sessão.                  | Webhook autenticado, se inscrito na instalação.                                                                           |

O caminho público da loja é `/apps/ocean-activity`; a Shopify encaminha para `/proxy/activity`. Não envie uma assinatura fabricada pelo navegador nem trate o caminho interno como uma API pública sem autenticação.

## Modelo de dados

Os schemas local e PostgreSQL contêm os mesmos modelos de domínio, com providers e históricos de migrations distintos.

| Modelo                  | Responsabilidade                                                              | Identificação / observação                                                                         |
| ----------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `Session`               | Sessões e tokens administrados pelo SDK Shopify.                              | `id` primário; contém dados sensíveis.                                                             |
| `ActivityEvent`         | Eventos de navegação e eventos técnicos de identidade.                        | `eventId` primário global; `shop`, cliente verificado, produto, quantidade e horário.              |
| `CustomerIdentityGrant` | Hash, validade e eventual revogação da credencial do Pixel.                   | `id` e `tokenHash` único; o valor bruto não é persistido neste modelo.                             |
| `PersistentCart`        | Snapshot comercial com itens JSON, contexto B2B, versão, totais e vencimento. | Único por `shop + companyId + companyLocationId + customerId`.                                     |
| `CartMutation`          | Recibo idempotente das alterações de carrinho.                                | Único por `shop + customerId + mutationId`.                                                        |
| `CartControl`           | Pausa, medição e flags de armazenamento por loja.                             | `shop` primário. Não expira com o carrinho.                                                        |
| `CartDraftAttempt`      | Prévia, ator, versão, estado e referência nativa do rascunho.                 | Único por `shop + cartId + generation + cartVersion`; FK para o carrinho, com exclusão em cascata. |
| `CartPrivacyRequest`    | Solicitações administrativas de dados comerciais.                             | Único por `shop + requestId`; expiração própria.                                                   |
| `CartBinding`           | Estrutura de vínculos preservada para compatibilidade histórica.              | Não habilita recuperação entre dispositivos no fluxo ativo.                                        |
| `CartOrderReceipt`      | Estrutura histórica de recibos de pedidos.                                    | Sua presença não comprova uma assinatura ativa de pedidos nem conversão automática.                |
| `CartLifecycle`         | Estrutura histórica de ciclo de vida e geração.                               | Campos históricos não equivalem a recursos ativos de recuperação.                                  |

```mermaid
erDiagram
  PersistentCart ||--o{ CartDraftAttempt : possui
  PersistentCart {
    string id PK
    string shop
    string companyId
    string companyLocationId
    string customerId
    int version
    string generation
    string itemsJson
    datetime expiresAt
  }
  CartDraftAttempt {
    string id PK
    string cartId FK
    string shop
    int cartVersion
    string stage
    string draftId
    datetime expiresAt
  }
```

Essa é a relação explícita entre modelos no schema. Associações dos demais registros por `shop` ou identificadores Shopify são lógicas; não foram representadas como chaves estrangeiras inexistentes. Empresas, locais e compradores são entidades nativas da Shopify, não tabelas locais duplicadas.

<a id="consultas-e-indicadores"></a>

## Consultas e indicadores

| Tela / informação     | Universo efetivamente utilizado                                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Painel e Atividades   | Até 100 eventos mais recentes da loja, excluindo `authenticated_proxy_request`. Gráficos/ranking não representam todo o histórico.                             |
| Filtros de Atividades | Aplicados no navegador aos eventos carregados; não há seletor global de período nessa tela.                                                                    |
| Clientes monitorados  | 25 compradores por página, somente com identidade verificada e eventos de navegação aceitos; busca e empresa filtram a página atual.                           |
| Ficha do comprador    | Totais nos registros disponíveis; linha do tempo de 50 eventos por página, com cursor; até 12 produtos de maior interesse.                                     |
| Todos os produtos     | 36 grupos de produto por página, com acesso às páginas seguintes.                                                                                              |
| Carrinhos             | 25 registros por página; filtros no servidor. Ativos/inativos são contagens da loja; o potencial soma carrinhos com status persistido `ACTIVE` e não vencidos. |
| Origem dos carrinhos  | Subtotais dos registros da página filtrada; nos detalhes, itens do carrinho selecionado.                                                                       |
| Rascunhos             | 25 referências locais por página; apenas sucesso e ainda retidas. Busca, gráfico e métricas monetárias usam os registros exibidos com valor conhecido.         |

As consultas não implementam percentuais de crescimento versus período anterior, previsão de receita, recuperação comercial automática ou confirmação de pagamento. A interface atualiza os dados em carregamentos/revalidações e pelo botão de atualização; não há canal de atualização em tempo real por WebSocket.
