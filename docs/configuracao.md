# Configuração e ambientes

[Índice](README.md) · [Desenvolvimento](desenvolvimento.md) · [Operação](operacao.md)

## Configurações Shopify existentes

| Arquivo                                                                           | Papel observado                                                                                                                                                              |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`shopify.app.toml`](../shopify.app.toml)                                         | Configuração padrão herdada do desenvolvimento; possui URL de exemplo, cinco escopos e exemplos de metaobjetos do template. Não representa a configuração oficial publicada. |
| [`shopify.app.ocean-joias-oficial.toml`](../shopify.app.ocean-joias-oficial.toml) | Configuração oficial identificada nos registros de publicação; contém os seis escopos existentes, URL da instalação e App Proxy.                                             |
| `shopify.app.ocean-brasil.toml`, `shopify.app.ocean-joias.toml`                   | Outras configurações preservadas. Não selecionar apenas pelo nome: confirmar identidade e destino antes de qualquer operação.                                                |
| [`shopify.web.toml`](../shopify.web.toml)                                         | Comandos locais: gerar Prisma, aplicar migrations e iniciar o React Router em desenvolvimento.                                                                               |

Não copie valores da instalação oficial para testes. O Shopify CLI pode atualizar URLs e configurações durante `app dev`; selecione explicitamente a configuração de desenvolvimento.

### Versões de API declaradas

| Uso                                   | Versão no código/configuração                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Admin SDK e troca de token online     | `ApiVersion.July26`, correspondente a `2026-07`.                                                          |
| Webhooks da configuração oficial      | `2026-10`.                                                                                                |
| Webhooks da configuração padrão local | `2027-01`.                                                                                                |
| Web Pixel                             | A configuração da extensão não declara uma `api_version`; o pacote resolve Web Pixels Extension `2.18.0`. |

As versões são registradas como estão. Esta documentação não unificou configurações nem promoveu versões.

## Escopos existentes

A configuração oficial declara:

```text
read_customer_events,read_customers,read_products,write_app_proxy,write_pixels,write_draft_orders
```

| Escopo                 | Uso na aplicação                                                       |
| ---------------------- | ---------------------------------------------------------------------- |
| `read_customer_events` | Integração do aplicativo com eventos de clientes e Pixel.              |
| `read_customers`       | Consulta de compradores, vínculos empresariais e locais B2B.           |
| `read_products`        | Enriquecimento e validação de produtos/variantes.                      |
| `write_app_proxy`      | Integração configurada de App Proxy.                                   |
| `write_pixels`         | Configuração da extensão Web Pixel da instalação.                      |
| `write_draft_orders`   | Validação e criação de pedidos de rascunho sob autorização individual. |

O campo `SCOPES` do processo precisa refletir a instalação e os escopos realmente concedidos. Declarar uma permissão não a concede, e o botão da interface não substitui as verificações do backend. O acesso de leitura associado a rascunhos pode constar como implícito na concessão de escrita; o projeto não solicita separadamente novos escopos de leitura de pedidos.

O arquivo padrão local não declara `write_draft_orders`. Essa diferença é documentada; nenhuma ampliação de escopo é realizada a partir deste guia. `read_orders` não faz parte da lista oficial.

## Variáveis do aplicativo

O [arquivo de exemplo](environment.example) contém apenas placeholders de desenvolvimento. Segredos devem permanecer no ambiente privado e no gerenciador de variáveis existente, fora do controle de versão.

| Nome                               | Função / comportamento                                                                                                                      | Sensibilidade                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `SHOPIFY_API_KEY`                  | Identifica o aplicativo; deve corresponder à configuração escolhida.                                                                        | Identificador de configuração; não é token de acesso.     |
| `SHOPIFY_API_SECRET`               | Validação criptográfica e configuração do SDK.                                                                                              | Segredo; nunca incluir em imagens, logs ou documentação.  |
| `SHOPIFY_APP_URL`                  | URL externa do backend e origem esperada em ações administrativas.                                                                          | Configuração da instalação.                               |
| `SCOPES`                           | Lista de escopos do SDK; manter coerente com a concessão existente.                                                                         | Configuração de autorização.                              |
| `OCEAN_TARGET_SHOP`                | Loja permitida para ingestão, identidade e operações comerciais.                                                                            | Identificador da instalação.                              |
| `OCEAN_STOREFRONT_ORIGINS`         | Origens HTTPS permitidas, separadas por vírgula; usadas também na validação da URL do evento.                                               | Configuração de segurança; sem wildcard no código.        |
| `OCEAN_INGESTION_ENABLED`          | `true` habilita ingestão. Em desenvolvimento há fallback habilitado quando não definido; `false` desabilita.                                | Controle operacional.                                     |
| `OCEAN_PROXY_ENABLED`              | `true` habilita emissão de grants de identidade. Tem fallback de desenvolvimento semelhante ao da ingestão.                                 | Controle operacional.                                     |
| `OCEAN_CART_ENABLED`               | Deve ser exatamente `true` para o App Proxy de carrinhos. Também exige `CartControl.enabled` e ausência de bloqueio por armazenamento.      | Controle operacional.                                     |
| `OCEAN_CART_AUDIENCE`              | O valor `b2b` determina a descrição exibida. A autorização real é a identidade assinada e o vínculo B2B; o piloto por cliente foi removido. | Rótulo/configuração legada de apresentação.               |
| `OCEAN_CART_DRAFT_ENABLED`         | Deve ser exatamente `true` para operar rascunhos. Independente da pausa de carrinhos.                                                       | Controle operacional.                                     |
| `OCEAN_CART_DRAFT_ADMIN_ALLOWLIST` | IDs de funcionários separados por vírgula, se houver restrição adicional. Vazia não elimina as permissões nativas necessárias.              | Regra administrativa; não publicar identificadores reais. |
| `SHOP_CUSTOM_DOMAIN`               | Domínio adicional opcional, encaminhado à configuração do SDK.                                                                              | Configuração da instalação.                               |
| `DATABASE_URL`                     | Conexão utilizada pelo schema PostgreSQL e por seu runtime. O schema SQLite da raiz possui URL fixa e não usa essa variável.                | Segredo quando contém credenciais.                        |
| `NODE_ENV`                         | Define comportamento de desenvolvimento e inicialização da manutenção em produção.                                                          | Runtime.                                                  |

### Variáveis de host e ferramentas

| Nome                                                | Onde é utilizado                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `PORT`, `HOST`                                      | Porta/host do servidor de produção; o Vite também trata host/porta durante desenvolvimento.                |
| `FRONTEND_PORT`                                     | Configuração de HMR no Vite, quando aplicável ao host externo.                                             |
| `CART_TEST_PG_BIN`                                  | Diretório dos binários PostgreSQL no runner local; padrão `/usr/lib/postgresql/18/bin`.                    |
| `CART_TEST_DATABASE_URL`, `CART_TEST_CLIENT`        | Overrides internos da suíte. Por padrão os runners criam bases isoladas; não apontar overrides a produção. |
| `CART_STORAGE_ESTIMATE`                             | Habilita o ensaio opcional de armazenamento no runner PostgreSQL local.                                    |
| `OCEAN_TEST_PLAYWRIGHT`                             | Caminho de uma instalação existente do Playwright para os testes de navegador anteriores.                  |
| `OCEAN_TEST_AXE`                                    | Caminho do axe-core no teste visual existente.                                                             |
| `OCEAN_DOCS_PLAYWRIGHT`, `PLAYWRIGHT_BROWSERS_PATH` | Instalação existente e executáveis do navegador usados na [galeria sintética](screenshots/README.md).      |

Os scripts históricos de prévia têm variáveis próprias, como `OCEAN_PREVIEW_BACKUP`. Eles não são necessários para as capturas deste README e podem processar dados reais; não usá-los como atalho para material compartilhável.

### Variáveis históricas sem habilitação do fluxo ativo

`OCEAN_CART_CUSTOMER_ALLOWLIST`, `OCEAN_CART_RESTORE_ENABLED` e `OCEAN_CART_ORDER_WEBHOOK_READY` aparecem em documentos e ferramentas antigas. O código atual não usa esses nomes para reativar piloto, recuperação entre dispositivos ou integração de pedidos. Não tratá-los como opções funcionais de configuração.

## Pixel e embeds do tema

- O Web Pixel é configurado com `endpointUrl` HTTPS e o campo `accountID` declarado pela extensão. O endpoint deve pertencer à instalação autorizada.
- A extensão declara analytics necessário, marketing/preferências não necessários e venda de dados desabilitada. A identidade observa `Shopify.customerPrivacy` no navegador.
- O embed **Verificacao Ocean** disponibiliza a identificação. O embed **Carrinhos salvos Ocean** depende de sua opção `enabled` e do contexto Liquid `customer.b2b?`, empresa e local atuais.
- Ativação de embed é uma alteração de tema; não é necessária para editar documentação nem deve ser executada automaticamente em uma publicação apenas visual.

## Webhooks: código não equivale a inscrição

Existem handlers de desinstalação, atualização de escopos e privacidade. O template padrão declara as duas primeiras assinaturas; a configuração oficial auditada não declara assinaturas de privacidade. [`cart-persistence/webhooks.proposed.toml`](cart-persistence/webhooks.proposed.toml) é uma proposta preservada, não prova de ativação.

Confirme as assinaturas efetivas da instalação em uma manutenção autorizada antes de depender de automação de privacidade. Esta auditoria consultou arquivos locais, não o estado remoto das assinaturas.
