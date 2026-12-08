# Retenção de carrinhos — 7 dias

Aplicada em produção em 04/12/2026, após aprovação das validações automatizadas. O salvamento está habilitado para compradores B2B autenticados; recuperação entre dispositivos permanece removida. Não houve criação de serviço, ambiente, banco ou plano.

## Regra efetiva

- Prazo de 7 × 24 horas desde a última inclusão, remoção ou alteração de quantidade dos produtos. A referência é `PersistentCart.updatedAt`, que representa a movimentação efetiva.
- Conteúdo idêntico, leitura, login, navegação, relatório administrativo e alterações apenas de apresentação/propriedades não renovam o prazo. Mudança apenas de propriedades pode atualizar o snapshot, conservando `updatedAt` e `expiresAt`.
- O navegador não recria automaticamente um snapshot excluído ao apenas reencontrar os mesmos produtos no carrinho nativo. Precisa observar alteração de produtos/quantidades. Eventos de mutação sem diferença efetiva também não recriam o registro.
- Indicadores, listagem padrão e detalhes respeitam o vencimento. A remoção física é automática na inicialização e a cada hora, pelo processo já existente; pode haver até um ciclo de limpeza entre o vencimento e a exclusão física. Não há polling adicional no navegador nem serviço de agendamento novo.
- Vínculos por loja, empresa Shopify, local B2B e comprador permanecem intactos, com isolamento de produtos entre compradores.
- A retenção é fixa no backend e enviada ao painel, evitando texto/configuração divergente. O painel apresenta 7 dias, explica o que renova o prazo e mostra o vencimento por carrinho.

## Carrinhos existentes

Migration `20261204120000_cart_retention_seven_days`: aplica o menor prazo entre o vencimento anterior e a última movimentação + 7 dias. Não usa o momento do deploy como nova movimentação. Os recibos idempotentes e vínculos históricos de carrinho também têm a retenção encurtada; os prazos independentes das solicitações de privacidade não foram alterados.

Havia 1 carrinho: mantidos ID, empresa, local, comprador, produtos, quantidades, versão 3 e última movimentação em 03/12/2026 às 17:25:51.889 UTC. Vencimento ajustado de 03/03/2027 para **10/12/2026 às 17:25:51.889 UTC** (14:25:51 em São Paulo). Nenhum carrinho estava vencido na aplicação; nenhum precisou ser excluído imediatamente. Os cenários com mais de 7 dias e o limite exato foram testados com dados fictícios.

## Validação

40 testes aprovados no SQLite e 40 no PostgreSQL local isolado. O pacote exato de produção passou por build, TypeScript e ESLint. A migration foi aplicada em PostgreSQL local, reaplicada pelo Prisma sem repetição e conferida contra o schema sem diferenças.

Cobertura inclui: migração dos prazos existentes sem modificar vínculos/conteúdo/movimentação; inclusão, remoção e quantidade; metadados sem renovação; repetição/idempotência; conteúdo idêntico já vencido sem ressurreição; navegação/login sem recriação; fronteira de 7 dias; exclusão; busca/indicadores; isolamento B2B; assinatura real do SDK; pausa e limites de armazenamento; regressão da ingestão e dos loaders do Pixel.

Em produção, App Proxy: B2B válido 200; empresa ou local incorretos 403; anônimo 401; assinatura inválida 400; recuperação removida 400. Duas requisições idênticas de escrita retornaram `unchanged` e versão 3. Comparação posterior confirmou carrinho integralmente igual, incluindo última movimentação e vencimento.

Pixel: mesmo ID `3064299620`, configurações e escopos, comparados com a instalação previamente validada. Arquivos, servidor, SDK, ingestão, configuração do app e dados estruturais do Pixel preservados. Backup restaurado manteve 1 sessão, 10.963 eventos e 3.186 identificações; na conferência final havia 10.966 eventos e 3.188 identificações, com operação normal. Logs finais sem falhas da aplicação. A verificação inicial via token armazenado encontrou token expirado; o SDK existente renovou a sessão normalmente, sem alteração no fluxo de autenticação. A comparação das configurações utilizou a última leitura válida da instalação anterior e a leitura válida após a publicação.

## Consumo do PostgreSQL

Ensaio físico local com dados fictícios, mantendo 1.000 snapshots ativos de 20 itens e o mesmo fluxo médio de alterações:

| Janela | Recibos de alterações retidos | Tabelas e índices |
| --- | ---: | ---: |
| 90 dias | 30.000 | 14.598.144 bytes (14,60 MB) |
| 7 dias | 2.334 | 3.022.848 bytes (3,02 MB) |

Redução estimada de **79,3% nesse cenário dos carrinhos**, sem pressupor queda dos 1.000 snapshots ativos. É uma comparação sintética, não previsão do banco completo. Pixel, WAL, backups, fragmentação e espaço já alocado são independentes. A exclusão permite reutilizar espaço e não garante diminuição imediata do volume físico/faturado. Não houve contratação ou alteração de plano.

Medição preventiva final: 139.093.580 bytes, somando bancos + WAL + reserva de 64 MiB, conforme o controle existente. Limites preservados: alerta em 300.000.000 e interrupção de novos salvamentos em 350.000.000 bytes. Botão **Desativar novos salvamentos** continua disponível.

## Versões e rollback

- Backend: `7fd1d5e9-a5a4-4e20-92eb-d2ca7480be42`, SUCCESS.
- Shopify: `ocean-carts-retention7-20261204`, ID `1279650529281`.
- Migration SHA-256: `019dc27dcdc82dea37b1bcf4c17436956af0fde1042d7da5d0703863ca1f620c`.
- Backend anterior: `41130ab9-bc72-4bc9-a153-6879271eeaa7`.
- Shopify anterior: `ocean-company-carts-20261203`.
- Tema, embed ativado, App Proxy, escopos e variáveis do ambiente mantidos; somente a versão do código da extensão foi atualizada.

Backup atualizado em `backups/cart-homologacao-retention7-20261204/postgres-before.dump`, 728.797 bytes, SHA-256 `467e8dd709f10ca600bcf36f1b35f8c8e1cc8c83243b9303051b2d1a8fb94fc8`. Restauração local e ensaio confirmados, com comparação dos dados do Pixel e de todos os campos existentes dos carrinhos, exceto a alteração autorizada de vencimento. Fonte exata anterior e manifestos registrados no mesmo diretório privado e ignorado pelo Git.

Se houver necessidade de rollback, primeiro pausar novos salvamentos. Restaurar o código anterior no mesmo serviço e manter o recurso pausado, pois o código anterior volta a calcular 90 dias para futuras alterações. Não restaurar o banco inteiro sobre eventos novos do Pixel, não executar DROP/reset e não ampliar prazos dos registros ao reverter código. Recuperação seletiva de carrinhos, se necessária, deve partir do backup privado e respeitar o novo limite de 7 dias. Nenhum rollback foi necessário nesta publicação.

Evidências: `evidence/retention7-release.json`, `retention7-tests-*.tap`, `retention7-build.txt`, `retention7-typecheck.txt`, `retention7-lint.txt`, `retention7-proxy-smoke.json`, `retention7-unchanged-smoke.json` e `storage-retention7.json`.
