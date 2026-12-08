# CARRINHOS — origem comercial e filtro local

Publicado em 04/12/2026. Backend ativo: `383efa9a-4b4b-4c80-b98d-55ccdcfb982c` (SUCCESS). Salvamentos B2B habilitados. Painel: https://admin.shopify.com/store/mrdvrf-6a/apps/ocean-activity-ocean-joias-1/app/carrinhos

## Comportamento

A classificação utiliza exclusivamente o SKU da variante já capturado da Shopify, com espaços das extremidades removidos para comparação e conversão para maiúsculas. O SKU original exibido/armazenado não é reescrito:

| SKU para comparação | Origem | Identificação |
| --- | --- | --- |
| Começa com `INST` | China | Laranja |
| Outro SKU comercial preenchido | Brasil | Verde |
| Ausente, nulo, vazio ou somente espaços | Origem não identificada | Cinza |

Título, tags, coleção, fornecedor e depósito não participam da regra. O mesmo classificador é usado no enriquecimento dos produtos, nos novos salvamentos, no cálculo de subtotais, na revisão dos registros e na exibição/filtro. Um campo `origin` antigo ou divergente não é considerado autoridade.

O cabeçalho ORIGEM da tabela de produtos contém **Todos** (padrão), **Brasil** e **China**. A troca filtra os itens já carregados em memória com estado React local, sem navegação, recarga, gravação ou consulta adicional ao backend. Ao abrir outro carrinho, o filtro volta a Todos. Itens sem SKU aparecem em Todos, com sinalização cinza. Há mensagem para filtro sem resultados.

O filtro não altera o valor total, subtotais Brasil/China ou conteúdo do carrinho. Valores de itens sem SKU continuam no total geral, sem atribuição indevida aos subtotais Brasil ou China. A estrutura e o layout do painel foram mantidos, acrescentando o seletor, as identificações coloridas e uma contagem informativa dos itens visíveis.

## Integridade e registros existentes

A rotina `npm run cart:refresh-origins -- --dry-run` revisa os registros; `--apply` atualiza somente `itemsJson` (campo de origem dos itens), `brazilTotal` e `chinaTotal`, quando necessário. Não altera SKU, produto, quantidade, preço, valor total, vínculos B2B, status, versão, hash do conteúdo, última movimentação ou vencimento. A atualização usa comparação da versão e conteúdo anteriores para evitar sobrescrever uma edição concorrente. Repetir a revisão não regrava registros já consistentes.

A rotina recusa correção automática de JSON inválido ou de registros cujo total calculado não corresponda ao total original, sinalizando-os sem alterar o valor. Não encontrou esses casos em produção.

Resultado da revisão em produção: **1 carrinho revisado, 0 correções necessárias, 0 conflitos, 0 registros inválidos e 0 totais inconsistentes**. O registro existente já estava classificado corretamente. A comparação integral antes/depois confirmou sua preservação, incluindo versão 3, última movimentação de 03/12/2026 e vencimento de 10/12/2026. Não foram criados produtos nem carrinhos de teste em produção.

Retenção mantida em 7 dias desde a última alteração efetiva de produtos/quantidades. A correção e o filtro não renovam o prazo. Recuperação entre dispositivos permanece removida.

## Validações e evidências

- **49 testes aprovados no SQLite e 49 no PostgreSQL local isolado**. Cobrem `INST`, caixa mista, espaços nas extremidades, prefixo obrigatório, SKU ausente, metadados contraditórios, carrinhos mistos, subtotais, integridade, correção idempotente, edição concorrente, isolamento B2B, retenção, autenticação e regressão do Pixel.
- Build, TypeScript e ESLint aprovados no pacote exato publicado.
- Teste interativo no Chromium com o componente real e dados fictícios: Todos/Brasil/China, cores calculadas, origem não identificada, filtro vazio, reinicialização ao trocar carrinho e layout móvel. **Zero requisições durante a filtragem**, nenhum erro de JavaScript, dados e totais originais intactos.
- Os títulos fictícios foram deliberadamente opostos à origem do SKU para provar que o título é ignorado. As capturas são de uma prévia local identificada como teste.
- Verificação do código efetivamente publicado: SKU ` inst001 ` classificado como China e exemplo misto em memória com subtotais corretos, sem inserir dados de teste em produção.
- App Proxy após o deploy: B2B válido 200; empresa/local incorretos 403; anônimo 401; assinatura inválida 400; recuperação removida 400.
- Pixel: mesmo ID `3064299620`, configurações e escopos. Arquivos da extensão, ingestão, servidor e SDK preservados. Contagens finais: 1 sessão, 10.966 eventos e 3.188 identificações. Logs finais sem falhas da aplicação.

Evidências locais:

- `evidence/origem-release.json`
- `evidence/origem-tests-sqlite.tap`, `origem-tests-postgres.tap`
- `evidence/origem-build.txt`, `origem-typecheck.txt`, `origem-lint.txt`
- `evidence/origem-browser.json`, `origem-proxy-smoke.json`
- [Todos](evidence/origem-todos.png), [Brasil](evidence/origem-brasil.png), [China](evidence/origem-china.png), [Móvel](evidence/origem-mobile.png)

## Publicação, backup e rollback

Backup PostgreSQL atualizado e restaurado localmente: `backups/cart-homologacao-origins-20261204/postgres-before.dump`, 729.169 bytes, SHA-256 `3f4ff0546895b09dda8b7ff70553ebd1899efbaaa5673e0f44788b39f13ec938`. Dados e schema do Pixel preservados no ensaio. Fonte exata anterior também arquivada no diretório privado, com checksum e manifestos. Backups permanecem fora do Git.

A publicação usou somente o backend, PostgreSQL e App Proxy existentes. Permanecem dois serviços originais e um ambiente. Não houve nova migration, alteração de schema, publicação de tema, atualização das extensões Shopify, solicitação de escopos ou contratação de plano. Limites de 300 MB para alerta e 350 MB para interrupção de novos salvamentos mantidos. Fretes, estoque, checkout e pedido mínimo não foram alterados.

Versão anterior para rollback: `7fd1d5e9-a5a4-4e20-92eb-d2ca7480be42`. Em caso de necessidade, pausar salvamentos e restaurar a fonte/imagem anterior no mesmo serviço, mantendo os dados classificados. Não restaurar o banco inteiro sobre novos eventos do Pixel nem excluir dados. O botão **Desativar novos salvamentos** permanece disponível. Nenhum rollback foi necessário.

A chave temporária usada no backup e implantação foi revogada ao concluir.
