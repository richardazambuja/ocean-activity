> Atualização de ORIGEM e filtro local: [ORIGEM-SKU-2026-12-04.md](ORIGEM-SKU-2026-12-04.md).

> Atualização de 04/12/2026: a retenção vigente passou para **7 dias**. Este relatório registra a publicação anterior; veja [RETENCAO-7-DIAS-2026-12-04.md](RETENCAO-7-DIAS-2026-12-04.md) para a regra atual e as validações.

# Publicação definitiva — 03/12/2026

Salvamento liberado para compradores B2B autenticados no aplicativo existente. A recuperação de carrinhos entre dispositivos foi removida do escopo e do código ativo. O recurso apenas registra o carrinho nativo da Shopify para acompanhamento comercial.

Painel: https://admin.shopify.com/store/mrdvrf-6a/apps/ocean-activity-ocean-joias-1/app/carrinhos

## Resultado e validações

- 32 testes aprovados no SQLite e 32 no PostgreSQL local isolado, com dados fictícios. Incluem autenticação real do SDK/App Proxy, vínculo B2B nativo, isolamento por loja/empresa/local/comprador, concorrência, remoções, retenção, deduplicação, pausa e limites de armazenamento.
- Migrations aplicadas duas vezes em PostgreSQL local, sem operações pendentes, e comparação de schema sem diferenças. Backup real restaurado localmente; sessões, eventos e identificações do Pixel, além dos campos existentes dos carrinhos, permaneceram idênticos após as migrations.
- Build, TypeScript e ESLint aprovados; configuração do app, consulta GraphQL e Liquid validados com Shopify CLI/AI Toolkit.
- Verificações HTTP em produção: B2B válido 200; empresa e local incorretos 403; anônimo 401; assinatura falsa 400; operação de recuperação removida 400. Respostas válidas sem cache e sem envio dos produtos salvos ao navegador.
- Duas requisições de salvamento com o conteúdo existente do cliente autorizado retornaram `unchanged`, mantendo versão 3 e as datas originais. Nenhum produto foi alterado nesses testes em produção.
- A homologação manual de oito cenários informada pelo lojista pertence à etapa anterior. Nesta publicação foram executadas as validações automatizadas e operacionais acima; não se atribui uma nova sessão manual de login/navegação à equipe.

## Dados empresariais e painel

A chave exclusiva é loja + ID da empresa Shopify + ID do local B2B + ID do comprador. Não se agrupam produtos de compradores distintos. O servidor autentica a assinatura do App Proxy e confirma a associação entre comprador, empresa e local via Admin API; dados de empresa enviados pelo navegador não são considerados prova de autorização. Não consulta autorizador externo nem atividade/expiração de catálogo.

O painel agrupa visualmente por ID de empresa e apresenta comprador e local individualmente, itens/imagens/SKUs/quantidades, subtotais Brasil e China, total estimado, última movimentação e status. Há busca geral e filtros de empresa, cliente, SKU, período, status e valor. A paginação apresenta 25 carrinhos; empresas com mais registros podem continuar na página seguinte. Inatividade de 24 horas é apenas um status administrativo.

Um registro antigo foi corrigido: empresa Shopify `7432142948` (Example Enterprise), local `8612053092`, comprador `31367954038884`, conforme o único vínculo B2B existente. Zero conflitos ou vínculos ambíguos. ID do carrinho, conteúdo, versão, última alteração e vencimento foram preservados. Quando houver ambiguidades ou colisões, a rotina conserva os registros e sinaliza o vínculo pendente, sem mesclar produtos.

Retenção: 90 dias desde a última alteração real de produtos/quantidades. Logout, inatividade e perda de acesso ao catálogo não excluem o snapshot administrativo. Leituras e repetições idênticas não renovam o prazo. Limpeza horária de dados vencidos no processo existente, sem serviço adicional. Preços exibidos são estimativas do catálogo Admin, sem frete e sem alterar preços/checkout.

## Versões e segurança da publicação

- Railway ativo: `41130ab9-bc72-4bc9-a153-6879271eeaa7`, estado SUCCESS. Imagem `sha256:5955e9e32b8949787ed799fe298b840ca0a93bc359433ae3a8126cae79394a47`.
- Shopify: `ocean-company-carts-20261203`, versão `1278480351233`.
- Tema mantido: `189880565860`, OCEAN CONSTELAÇÃO — Campanha 2026. Foi acrescentado somente o embed de carrinhos no arquivo de configurações; comparação estruturada confirmou que os demais ajustes e embeds permanecem iguais. Nenhum tema foi substituído/publicado.
- `OCEAN_CART_ENABLED=true`, `OCEAN_CART_AUDIENCE=b2b`, `CartControl.enabled=true`. A allowlist do piloto não limita o público definitivo. Variáveis antigas de recuperação permanecem false e não são utilizadas pelo código novo.
- Escopos originais mantidos. A consulta B2B foi executada com sucesso pelo próprio aplicativo usando `read_customers`; não foi solicitado `read_orders` nem outro escopo adicional.
- Pixel com o mesmo ID `3064299620`, mesmas configurações e mesmos arquivos. Sessões, SDK, servidor HTTP, ingestão, loaders de atividades/clientes/ficha e extensão Pixel foram preservados. Eventos aumentaram de 10.888 no backup final para 10.895 na conferência final, com ingestão operante; logs finais sem falhas da aplicação.
- Permanecem dois serviços originais (aplicativo e Postgres), um ambiente production e nenhuma infraestrutura/plano adicional.

Migrations novas: `20261203180000_cart_control` e `20261203190000_company_cart_context`. Acrescentam controle e campos/índice de empresa; substituem apenas a unicidade antiga por comprador pela unicidade de contexto. Nenhuma tabela ou registro existente é excluído. As tabelas históricas de recuperação ficam preservadas para não destruir dados, mas não recebem novas gravações do recurso.

## Armazenamento e impacto estimado

Medição do volume antes da publicação: aproximadamente 73,0 MB utilizados. O controle usa medição conservadora de todos os bancos PostgreSQL + WAL + reserva de 64 MiB, verificada antes de novas gravações e a cada minuto no processo existente. Medição final preventiva: 139,0 MB. A reserva permite interromper antecipadamente e contempla margem para arquivos compartilhados e crescimento entre medições.

Alerta em 300.000.000 bytes e interrupção persistente de novos salvamentos em 350.000.000 bytes, considerando também o tamanho projetado da gravação. O bloqueio é confirmado em transação antes de retornar erro. A retomada exige ação administrativa e nova medição abaixo do limite. Esses limites bloqueiam apenas o salvamento de carrinhos; o Pixel continua independente e pode continuar consumindo armazenamento.

Ensaio local: 1.000 snapshots com 20 itens e 30.000 alterações ocuparam 14.598.144 bytes em tabelas/índices: 1.884.160 de carrinhos, 12.648.448 de recibos idempotentes e 65.536 de controle. Aproximadamente 1,9 KB por snapshot e 422 bytes por alteração nesse conjunto compressível. Não é previsão universal: descrições, propriedades, fragmentação, concorrência e WAL variam. CPU e memória/custo monetário incremental não foram medidos sob tráfego real; não se promete custo zero. Não houve contratação ou alteração de plano.

O navegador utiliza eventos de mudança e debounce de 200 ms, sem polling. Requisições idênticas não atualizam carrinho, recibo ou prazo. A consulta empresarial usa filtro do local selecionado; os dados de produtos são enriquecidos somente quando o conteúdo muda. Nenhum atributo, produto ou quantidade é escrito no carrinho Shopify pelo recurso.

## Desativação e rollback

No painel CARRINHOS, usar **Desativar novos salvamentos**. O estado é compartilhado no PostgreSQL, sem cache de processo nem reinicialização; gravações serializam com essa mesma linha de controle. A equipe continua consultando os dados retidos. A retomada usa o mesmo controle e verifica o armazenamento.

Backup privado final: `backups/cart-homologacao-definitiva-final-20261203/postgres-before.dump`, 719.077 bytes, SHA-256 `96a2b73f129023d6ef956de825e4c498b990ec92539e6b2d82ab0104e458d73d`. Restauração e ensaio de migrations confirmados. O diretório também guarda fonte anterior, variáveis privadas, tema anterior, checksums e manifestos, fora do Git e com acesso restrito.

Backend anterior: `0c10dc67-c8ce-4750-8edd-6fdfb9bcb9bb`; Shopify anterior: `ocean-cart-pilot-20261203`. Para rollback: primeiro pausar salvamentos, desabilitar o embed e aplicar `OCEAN_CART_ENABLED=false` ao runtime. Restaurar a versão anterior do aplicativo/extensão, ou reconstruir o arquivo `backend-before.tar.gz` no mesmo serviço se a imagem não estiver disponível. Manter o recurso desligado na versão antiga, que desconhece o contexto empresarial. Preservar novas tabelas, colunas e dados; não executar reset, DROP ou restauração total por cima de eventos novos do Pixel. A cópia PostgreSQL foi validada para recuperação de desastre, não para sobrescrever produção após novas atividades.

## Evidências

Arquivos `evidence/company-tests-*.tap`, `company-build.txt`, `company-typecheck.txt`, `company-lint.txt`, `company-proxy-smoke.json`, `company-storage.json` e `company-release.json`. Backups e snapshots empresariais completos ficam no diretório privado, não no relatório público do repositório.
