> Registro histórico do piloto. Escopo definitivo, sem recuperação: [PUBLICACAO-DEFINITIVA.md](PUBLICACAO-DEFINITIVA.md).

Atualização para a publicação definitiva: **39 testes aprovados em SQLite e 39 em PostgreSQL local**, incluindo empresa B2B, correção idempotente dos registros, público autenticado, pausa imediata e limpeza que preserva o Pixel. Evidências: `evidence/tests-release.tap`, `evidence/tests-release-postgres.tap` e `PUBLICACAO-DEFINITIVA.md`. A homologação manual do salvamento foi informada como aprovada pelo responsável. A recuperação automática continua desligada. O texto abaixo registra a verificação anterior do piloto.

# Resultados dos testes locais

Execução final: 03/12/2026. **33 testes aprovados em SQLite e 33 em PostgreSQL 18 local; zero falhas e zero ignorados.** Nenhuma operação de teste foi feita no banco ou na loja de produção.

## Comandos e evidências

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm test` | 33/33 | `evidence/tests.tap` |
| `npm run test:postgres` | 33/33, PostgreSQL temporário encerrado ao concluir | `evidence/tests-postgres.tap` |
| Prisma migrate deploy local PostgreSQL | Baseline existente + migration de carrinhos aplicadas | Início de `evidence/tests-postgres.tap` |
| Segunda execução de migrate deploy | Nenhuma migration pendente | Mesmo arquivo |
| Prisma migrate status + diff | Atualizado, nenhuma diferença de schema | Mesmo arquivo |
| Preservação do Pixel na migration | Estrutura de Session/ActivityEvent/CustomerIdentityGrant idêntica; registros fictícios preservados | Teste 00 nos dois provedores |
| `npm run typecheck` | Aprovado | `evidence/typecheck.txt` |
| `npm run build` | Aprovado | `evidence/build.txt` |
| ESLint nos módulos/rotas de carrinhos, scripts, testes e asset | Aprovado | `evidence/lint.txt` (vazio = sem erros) |
| Prisma validate, schemas SQLite e PostgreSQL | Aprovados | `evidence/schema-sqlite.txt`, `evidence/schema-postgres.txt` |
| Shopify AI Toolkit — consulta B2B Admin 2026-07 | Consulta validada; escopos read_customers/read_companies | `evidence/shopify-admin.txt` |
| Shopify AI Toolkit — embed Liquid | Aprovado | `evidence/shopify-liquid.txt` |

O executor PostgreSQL cria um cluster local privado via Unix socket, sem usar a variável DATABASE_URL externa. A geração do cliente PostgreSQL é separada do cliente SQLite. Não provisiona Railway ou outro serviço remoto e não acessa dados de produção.

## Cobertura funcional

- Adição, alteração de quantidade, remoção, esvaziamento, propriedades e selling plans; classificação SKU Brasil/China e totais.
- Salvamento com recuperação desligada, sem B2B, autorizador externo, prova de catálogo ou escopo de pedidos; consulta comercial após logout.
- Retenção de 90 dias desde a última mudança; leituras e recuperação idêntica não renovam o prazo; expiração, purge e exclusão de privacidade.
- Recuperação em novo navegador/dispositivo, unidade B2B válida/inválida no Admin, quantidade limitada/422, preço atualizado e 150 variantes.
- Simultaneidade/CAS, idempotência/replay, mutationId reutilizado com outro corpo, troca de cliente e preservação do salvo em falha de recuperação.
- SDK oficial valida HMAC; assinatura falsa rejeitada; loja/cliente/timestamp/parâmetros duplicados; customerId no corpo não altera identidade.
- Lista de teste no backend: allowlist vazia nega o recurso sem modificar o carrinho salvo; ID assinado autorizado permite persistir. Desligar recuperação não bloqueia escrita.
- Cinco sincronizações sem alteração: apenas SQL de leitura, nenhum INSERT/UPDATE/DELETE e nenhum recibo adicional. Não há mutação Ajax no modo administrativo.
- Pedidos convertidos, identidade/token/versão/geração/itens exatos, webhook repetido/atrasado e ausência de recuperação automática de convertido.
- Painel CARRINHOS: busca, filtros, totais, isolamento de loja, detalhe renderizado e estado vazio.
- Regressão real do endpoint de atividades e loaders de painel/clientes/ficha com fixtures: grants, deduplicação, identidade, nomes, produtos e contagens.

## Limites da evidência

Os serviços de domínio, Prisma, SQL e controlador JS são reais. Shopify Admin/Ajax são simulados, exceto a autenticação HMAC exercitada pelo SDK oficial. Os dados são fictícios. Os testes locais não comprovam o comportamento do tema publicado, cookies reais, unidade B2B da loja, preço contextual real ou entrega do webhook.

As capturas de navegador anteriores, datadas de 02/12, são prévias locais com dados fictícios; não são evidência de homologação na loja. Os HTMLs podem ser regenerados com `node scripts/preview-carts.mjs`. O teste atual de renderização usa o componente atualizado e não cria rotas de bypass de autenticação.

Homologação real será feita no app/backend/banco existentes, com tema não publicado e allowlist de clientes fictícios, conforme `HOMOLOGACAO.md`. Isso depende da autorização de deploy. Ausência de integração com expiração do catálogo não é impedimento nem cenário a implementar/testar.
