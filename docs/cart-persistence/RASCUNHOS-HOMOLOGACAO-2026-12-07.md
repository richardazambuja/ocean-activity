# Rascunhos — deploy e homologação na loja oficial

Em 07/12/2026, a funcionalidade foi implantada no aplicativo, Railway e PostgreSQL existentes. O usuário aprovou a nova permissão na Shopify e confirmou o funcionamento do botão e a criação real do **#D32**. Não houve nova infraestrutura, contratação, alteração de Client ID/UID ou publicação de tema.

Painel: https://admin.shopify.com/store/mrdvrf-6a/apps/ocean-activity-ocean-joias-1/app/carrinhos

Rascunho criado: https://admin.shopify.com/store/mrdvrf-6a/draft_orders/1638200803428

## Público autorizado

A orientação inicial de um único administrador foi substituída pelo usuário durante a implantação: **“Todas as contas de vendedores e de administrador”**. Foi mantida essa orientação posterior. Cada funcionário precisa ter permissão nativa Shopify para gerenciar rascunhos; o backend usa token online individual, sem ampliar a permissão do funcionário com o token offline do aplicativo.

`OCEAN_CART_DRAFT_ENABLED=true`; lista administrativa adicional vazia. Não foi alterada a audiência dos carrinhos: compradores B2B autenticados continuam salvando normalmente. Recuperação entre dispositivos permanece desativada.

## Backup e rollback

- Backup completo atualizado em `backups/cart-homologacao-drafts-20261207/postgres-before.dump`, privado e fora do Git: **729.816 bytes**.
- SHA-256: `85929eee733d230df381b93c57a969857218ab9b55f826263752c6e9284bfa1c`.
- Restauração local isolada aprovada. A migration foi ensaiada sobre a restauração, com comparação de schema, contagens e conteúdo das tabelas do Pixel.
- Fonte exata anterior arquivada em `backend-before.tar.gz`, no mesmo diretório privado. SHA-256: `bc30d7d03f93427ee4672edcd79e3aace0df784ce1c320219f5a629eb162d15f`.
- Backend anterior: `383efa9a-4b4b-4c80-b98d-55ccdcfb982c`; imagem `sha256:977587652f3ff247069a8048c0e8c3bb9fde18204697dcaa9f4d06950478b0f3`.
- Backend publicado: `5171bc02-ed41-49dc-8203-3ae213ebc84f`, status `SUCCESS`.
- Versão Shopify anterior: `ocean-carts-retention7-20261204`.
- Versão Shopify publicada: `ocean-drafts-homolog-20261207`, `gid://shopify/Version/1283430842369`.

Para interromper novas operações de rascunho, definir `OCEAN_CART_DRAFT_ENABLED=false` e reiniciar/reimplantar o mesmo serviço. Uma chamada já enviada à Shopify pode concluir e deve ser reconciliada antes de qualquer repetição. Para rollback do backend, restaurar a versão anterior no serviço existente, preservando a nova tabela e referências. Não restaurar o banco inteiro sobre eventos novos, não excluir dados do Pixel e não apagar rascunhos nativos. Nenhum rollback foi necessário.

## Permissões e migration

Somente `write_draft_orders` foi acrescentado à declaração de escopos e à configuração do backend. As cinco permissões anteriores foram preservadas. `read_draft_orders` aparece entre os escopos concedidos por ser implícito na escrita; não foi solicitado separadamente. Configuração oficial: Client ID `0ffa63349c447b12b55fdf934f325fd5`, sem alteração.

O usuário aprovou a atualização na Shopify. O primeiro teste mostrou o botão bloqueado porque o campo `Session.scope` ainda continha a lista antiga. A flag já estava habilitada e a API nativa confirmava o escopo concedido. Foi sincronizado somente esse campo com `currentAppInstallation.accessScopes`, após confirmar que todas as permissões anteriores estavam presentes. Tokens, identificação da sessão, carrinhos e eventos não foram alterados. O usuário então confirmou o botão funcionando.

A única migration aplicada foi `20261204150000_cart_draft_attempts`, aditiva. Os logs confirmam a conclusão e a inicialização do servidor. Migrations anteriores e arquivos de Pixel, extensões, ingestão, App Proxy e autenticação foram comparados com a fonte anterior e preservados. Não houve novo deploy de tema; a versão Shopify manteve os mesmos arquivos e UIDs das extensões existentes.

## Resultado do teste real

| Campo | Resultado confirmado na API Shopify |
| --- | --- |
| Rascunho | **#D32**, `gid://shopify/DraftOrder/1638200803428` |
| Status | `OPEN`; nenhum pedido concluído associado |
| Empresa | Example Enterprise, `7432142948` |
| Local | Example Enterprise, `8612053092` |
| Comprador | Richard Azambuja Barreto, `31367954038884` |
| Contato empresarial | `4951965796` |
| Variante | `68054405382244` |
| SKU / origem | `PB-30` / Brasil |
| Quantidade | 1 |
| Preço unitário e total | R$ 1,70; iguais ao cálculo B2B nativo e ao conteúdo salvo |
| Faturamento e entrega | Conferidos contra os respectivos endereços do local B2B; ambos correspondem |
| Reserva | `reserveInventoryUntil=null` |
| Estoque agregado consultado | 1.583 antes e depois |
| Cobrança/fatura enviada | `invoiceSentAt=null` |
| Pedido concluído | `order=null` |
| Descontos | R$ 0,00 |
| Frete | `shippingLine=null`; pendente de revisão |

A prévia e a criação foram feitas pelo usuário autenticado no botão publicado. A conferência técnica adicional executou somente consultas e cálculo comercial, sem chamar `draftOrderCreate` por fora da ação administrativa.

O aplicativo gravou uma única tentativa `SUCCESS`, vinculada à versão 3 do carrinho, com ID e número nativos. O relatório administrativo retorna `displayStatus=DRAFT_GENERATED`. O status de persistência do carrinho continua `ACTIVE`, permitindo alterações futuras sem indicar venda concluída.

O teste de duplicidade no serviço publicado repetiu os caminhos de prévia e confirmação para a versão já convertida em rascunho, com o adaptador de API bloqueado para qualquer chamada. Ambos devolveram o mesmo #D32, com **zero chamadas nativas**, sem modificar o carrinho ou a referência. Não houve criação de um segundo rascunho. Uma consulta nativa pela correlação retornou exatamente um resultado, #D32, sem página adicional.

O carrinho foi comparado integralmente com o backup: conteúdo, IDs B2B, versão, totais e datas permaneceram iguais. Vencimento mantido em **10/12/2026 às 17:25:51.889 UTC** (14:25:51 em São Paulo), sete dias desde a última alteração efetiva. Visualização, prévia, criação e verificações não renovaram a retenção.

O carrinho real contém uma única variante Brasil. A validação local com carrinho misto e filtro China incluiu todos os produtos na confirmação e criação simulada. O usuário informou que ainda não testou a seleção de filtro nem a abertura pelo botão. Essas duas verificações manuais permanecem pendentes. O endereço gerado corresponde ao ID nativo conferido, mas isso não substitui clicar no botão. Não se presume que o teste real de uma variante comprove um carrinho misto.

## Regressão e evidências

- O pacote exato foi testado novamente em PostgreSQL local isolado: **72 aprovados, zero falhas**. Os testes anteriores também passaram em SQLite, Chromium, TypeScript, ESLint e build.
- App Proxy: B2B válido 200; empresa/local inválidos 403; anônimo 401; assinatura inválida 400; recuperação removida 400.
- Rota de rascunhos: GET 405; POST sem sessão administrativa rejeitado pelo SDK Shopify com 410, sem criação.
- Pixel: pré-teste CORS 204; mesmo ID `3064299620` e mesmas configurações. Contagens antes/depois: **1 sessão, 10.975 eventos e 3.189 identificações**, preservadas.
- Limites preventivos de 300 MB/350 MB mantidos. Não há polling novo, reserva, mutação de estoque, cobrança, desconto automático, frete inventado ou alteração de checkout/pedido mínimo.

Evidências sem credenciais:

- [Resumo de publicação e conferências](evidence/rascunho-release.json)
- [Suíte PostgreSQL do pacote publicado](evidence/rascunho-release-tests-postgres.tap)
- [Build Railway](evidence/rascunho-release-build.jsonl)
- [Versão Shopify publicada](evidence/rascunho-release-shopify.json) e [configuração validada](evidence/rascunho-release-config.json)
- [App Proxy](evidence/rascunho-release-proxy-smoke.json) e [HTTP/CORS](evidence/rascunho-release-http-check.json)
- [Relatório da implementação local e limites conhecidos](RASCUNHOS-LOCAL-2026-12-07.md)

Backups completos e snapshots que contêm dados pessoais ficam no diretório privado de backup, fora das evidências públicas e do Git.

A chave temporária de acesso ao Railway foi revogada após a conferência.
