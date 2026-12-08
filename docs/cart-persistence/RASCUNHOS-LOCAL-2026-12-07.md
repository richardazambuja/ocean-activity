# Pedidos de rascunho — implementação local

Resultado em 07/12/2026: implementação e validação local concluídas. Não houve deploy, alteração de configuração na loja, solicitação de escopos nem criação de rascunhos reais na Shopify. Os testes de API usam respostas simuladas; a homologação real ainda precisa acontecer após aprovação da publicação e do escopo.

## Comportamento implementado

- `GERAR PEDIDO DE RASCUNHO` apresenta confirmação de empresa, local B2B, comprador, modelos, unidades, endereços, total salvo e total vigente calculado pela Shopify.
- A origem Brasil/China permanece um filtro local de visualização. O backend lê o carrinho completo do banco e ignora produtos, preços ou filtros enviados pelo navegador.
- Empresa, local e contato empresarial são verificados pelo vínculo nativo do comprador na Shopify. O local deve pertencer à empresa e estar atribuído ao contato. Endereços são obtidos do local B2B; dados obrigatórios ausentes bloqueiam a criação com explicação.
- Variantes, quantidades e propriedades das linhas são transferidas por IDs Shopify. `draftOrderCalculate` calcula os preços comerciais no mesmo contexto empresarial; não são enviados preços sobrescritos pelo aplicativo.
- Produtos indisponíveis, variantes inválidas, estoque insuficiente com política `DENY`, vínculos inválidos e descontos não solicitados bloqueiam a operação. Política `CONTINUE` gera aviso para confirmação. Divergências de preços aparecem antes da criação.
- Na confirmação, preços, disponibilidade e contexto são consultados novamente. Uma mudança comercial exige nova confirmação.
- O sucesso registra ID, número e referência da versão do carrinho, mostra `ABRIR RASCUNHO` e deriva o status `RASCUNHO GERADO`. Esse status não representa uma venda concluída. Edições posteriores são sinalizadas e preservam o rascunho anterior.

O aplicativo não chama conclusão de pedido, envio de fatura/notificação nem mutações de estoque. A entrada de criação desabilita descontos automáticos, não informa frete e não solicita reserva de estoque. Frete, pedido mínimo, impostos e condições comerciais ficam destacados para revisão administrativa antes da finalização.

## Duplicidade, retenção e integridade

A migration `20261204150000_cart_draft_attempts` adiciona somente a tabela `CartDraftAttempt`, índices e vínculo com `PersistentCart`. Não modifica tabelas existentes do Pixel. Há versões próprias para SQLite e PostgreSQL.

Uma chave única por loja, carrinho, geração e versão, somada à aquisição transacional da tentativa, impede duas criações concorrentes da mesma versão. A confirmação é vinculada ao administrador autenticado e expira em cinco minutos. Preços e itens fornecidos pelo cliente não têm autoridade.

Timeout ou resposta incerta não provocam repetição automática de `draftOrderCreate`. A tentativa fica bloqueada, inclusive se o cliente editar o carrinho. `VERIFICAR RASCUNHO` faz somente uma consulta pela correlação gravada no rascunho. A referência só é recuperada se houver um único resultado compatível; ausência ou ambiguidade mantém o bloqueio para investigação, evitando duplicação.

Criar, visualizar, confirmar ou reconciliar um rascunho não renova a última movimentação nem os sete dias do carrinho. A expiração segue somente inclusões, remoções ou alterações de quantidade. Referências locais acompanham a retenção do carrinho; a limpeza local não exclui o rascunho nativo da Shopify. Pré-confirmações expiradas são removidas na manutenção existente. Os limites preventivos de 300 MB/350 MB continuam sendo respeitados antes de novas gravações; não há novo serviço nem polling.

## Segurança e escopos

A rota exige autenticação administrativa, validação de origem e token **online** do funcionário. O ID do funcionário precisa corresponder à identidade autenticada e seu `associated_user_scope` precisa permitir `write_draft_orders`. Assim, o token offline do aplicativo não amplia a permissão do funcionário.

Configurações preparadas, sem alteração em produção:

| Configuração | Comportamento |
| --- | --- |
| `OCEAN_CART_DRAFT_ENABLED` | Desativado por padrão. Somente `true` habilita novas ações. Retornar a `false` interrompe novas operações; uma chamada já enviada à Shopify pode concluir. |
| `OCEAN_CART_DRAFT_ADMIN_ALLOWLIST` | Lista opcional de IDs de funcionários para restringir a homologação. A ausência da lista mantém a exigência das permissões nativas do funcionário. |
| Novo escopo necessário | `write_draft_orders`. Não foi solicitado nem aplicado à loja. |

Não é necessário solicitar `read_draft_orders` separadamente: o acesso de escrita inclui o correspondente de leitura, conforme a [documentação de escopos](https://shopify.dev/docs/apps/build/authentication-authorization/manage-access-scopes). Os acessos existentes `read_customers` e `read_products` cobrem os campos empresariais e de variantes usados; não há solicitação de `read_companies`, `read_inventory`, `read_users`, `write_quick_sale` nem permissões de recuperação entre dispositivos. As listas emitidas pelo validador incluem alternativas de escopo, não uma lista cumulativa de exigências.

Referências oficiais: [rascunhos B2B](https://shopify.dev/docs/apps/build/b2b/draft-orders), [draftOrderCreate e permissão administrativa](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/draftOrderCreate), [draftOrderCalculate](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/draftOrderCalculate), [CompanyAddress](https://shopify.dev/docs/api/admin-graphql/2026-07/objects/CompanyAddress), [InventoryItem](https://shopify.dev/docs/api/admin-graphql/2026-07/objects/InventoryItem), [token exchange e escopos do funcionário](https://shopify.dev/docs/apps/build/authentication-authorization/implement-token-exchange?lang=node).

## Testes e evidências

| Validação | Resultado |
| --- | --- |
| SQLite local | 72 aprovados; zero falhas |
| PostgreSQL local isolado, usando schema e migrations de produção | 72 aprovados; zero falhas |
| TypeScript, ESLint e build do pacote PostgreSQL | Aprovados |
| Schema GraphQL Admin `2026-07` | Cinco operações e exemplo completo de entrada aprovados pelo Shopify AI Toolkit |
| Chromium, fluxo de confirmação/criação simulada | Aprovado; zero erros de console |
| Regressão do filtro de origem | Aprovada; zero requisições durante a filtragem |

As 72 verificações de cada banco incluem a regressão anterior de carrinhos/Pixel e os casos de rascunhos Brasil, China e mistos; empresa/local/comprador; endereços; preços divergentes; disponibilidade; concorrência e duplicidade; falhas definitivas e incertas da API; reconciliação; permissões administrativas; edição posterior; expiração e exclusão de referências. Não são 144 cenários diferentes: a mesma suíte foi executada em dois provedores.

No navegador, o filtro China foi selecionado e a confirmação incluiu os produtos Brasil e China. Cancelar criou zero rascunhos na simulação. Confirmar exigiu aceite explícito e criou um único rascunho simulado. O link administrativo, o status e o aviso de alterações posteriores foram verificados. A ausência do escopo deixou a ação desabilitada.

- [Resumo estruturado](evidence/rascunho-results.json)
- [SQLite](evidence/rascunho-tests-sqlite.tap) e [PostgreSQL](evidence/rascunho-tests-postgres.tap)
- [TypeScript](evidence/rascunho-typecheck.txt), [TypeScript PostgreSQL](evidence/rascunho-typecheck-postgres.txt), [ESLint](evidence/rascunho-lint.txt) e [build](evidence/rascunho-build.txt)
- [Validação GraphQL final](evidence/rascunho-graphql-validation.txt)
- [Resultados do navegador](evidence/rascunho-browser.json) e [regressão de origem](evidence/rascunho-origin-regression.txt)
- [Confirmação com filtro China](evidence/rascunho-confirmacao.png), [rascunho gerado](evidence/rascunho-gerado.png) e [alterações posteriores](evidence/rascunho-alteracoes-posteriores.png)

## Preservação do aplicativo existente

O pacote local de revisão em `/tmp/ocean-cart-drafts-local-8vnd8vi3` foi comparado com o pacote da publicação anterior. As extensões, código do Pixel, App Proxy, ingestão de atividades, autenticação existente, dependências, servidor e configuração oficial do aplicativo são idênticos byte a byte. Os arquivos de execução de carrinhos no pacote correspondem ao workspace. [Evidência de integridade](evidence/rascunho-source-integrity.json) e [manifesto local](evidence/rascunho-local-review.json).

Não houve alteração de tema, recuperação automática, frete, estoque, checkout, pedido mínimo, cadastro ou acesso ao catálogo. Os testes de regressão passaram. Isso comprova a preservação local; não equivale a uma nova verificação funcional do Pixel em produção nesta etapa.

## Limites conhecidos e homologação real pendente

- O limite nativo desta operação é 499 linhas. Um carrinho salvo com 500 linhas continua intacto e recebe explicação para revisão, sem truncamento.
- Linhas com plano de venda ou transformações de bundle incompatíveis exigem revisão manual. Nenhum produto é descartado silenciosamente.
- Estoque é uma consulta momentânea agregada por variante, sem reserva. Mudanças entre validação e criação continuam possíveis. Estoque e condições comerciais devem ser revisados antes da finalização.
- Se o total retornar diferente após a criação, a referência é mantida e a divergência é sinalizada para revisão; o aplicativo não altera automaticamente o rascunho.
- Disponibilidade real dos endereços, vínculos B2B, permissões da equipe e comportamento da API na loja ainda dependem da homologação real. Nenhum pedido real foi criado para demonstrar esses pontos.

## Procedimento proposto para publicação, após autorização

1. Fazer backup atualizado do PostgreSQL, confirmar restauração isolada e registrar a versão/backend/configuração atuais para rollback.
2. Revalidar a migration aditiva em uma restauração recente, preservando as tabelas e contagens do Pixel. Não executar reset nem migrations destrutivas.
3. Aprovar somente `write_draft_orders` no aplicativo oficial e alinhar a configuração de escopos do backend existente. A configuração padrão local de outro aplicativo não deve ser publicada.
4. Publicar no mesmo serviço, com `OCEAN_CART_DRAFT_ENABLED=false`, e conferir a regressão do Pixel e dos carrinhos.
5. Restringir à equipe de homologação e habilitar para validar rascunhos reais Brasil, China e mistos, vínculos, preços, estoque, falhas e prevenção de duplicidade. Revisar os rascunhos manualmente, sem concluir pedidos, enviar cobranças ou reservar estoque.
6. Somente após aprovação da homologação, ampliar aos administradores com permissão nativa. Não há alteração de embed nem publicação de tema para esta função administrativa.
7. Se houver falha, desligar a flag imediatamente e restaurar a versão anterior do backend. Manter a tabela aditiva e os dados para auditoria; não apagar carrinhos, referências ou dados do Pixel. Reconhecer operações em andamento antes de qualquer tentativa manual de repetição.

Nenhuma dessas etapas de produção foi executada nesta tarefa.
