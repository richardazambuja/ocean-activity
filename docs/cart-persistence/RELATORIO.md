> Registro histórico do piloto. Escopo definitivo, sem recuperação: [PUBLICACAO-DEFINITIVA.md](PUBLICACAO-DEFINITIVA.md).

Status posterior: o deploy controlado foi autorizado e executado. Consulte `IMPLANTACAO-2026-12-03.md` para o estado atual; o texto abaixo registra a preparação anterior.

# Persistência de carrinhos — entrega local revisada

Revisão: 03/12/2026. Escopo: salvar, atualizar e consultar carrinhos por cliente, com retenção de 90 dias. Recuperação é uma função separada. Nenhum deploy, migration remota, alteração de escopo, publicação de tema ou mudança de variáveis remotas foi realizado.

## Resultado

A persistência reutiliza o PostgreSQL, o Railway e o App Proxy existentes. Foram mantidos o painel CARRINHOS, os modelos, o controle de concorrência, a idempotência, os indicadores, a privacidade e a implementação de recuperação já concluídos.

Foi removido o adaptador externo dos carrinhos. Leitura e salvamento não exigem autorizador externo, prova de catálogo, atividade recente, escopo de pedidos ou webhook homologado. A expiração de acesso ao catálogo está fora deste projeto e não é implementada nem usada como pré-requisito.

O SDK oficial valida a assinatura Shopify antes de usar `shop`, `logged_in_customer_id` e `timestamp`. A loja precisa corresponder à sessão e a `OCEAN_TARGET_SHOP`. Cliente anônimo, assinatura inválida, parâmetros duplicados e assinatura antiga são rejeitados. O cliente informado no corpo não escolhe o dono do carrinho. A janela de validade da assinatura protege a requisição; não define a retenção do carrinho.

## Salvamento e consulta comercial

- O serviço só aceita clientes com ID numérico presente em `OCEAN_CART_CUSTOMER_ALLOWLIST`, além de `OCEAN_CART_ENABLED=true`. Lista ausente/vazia bloqueia todos. A identidade continua vindo da assinatura Shopify, nunca do corpo. O embed tem seu próprio checkbox, desligado por padrão.
- O controlador observa alterações fetch/XHR, formulários de carrinho, foco, rede e retorno à página. Eventos próximos são agrupados por 200 ms; não há polling periódico. Salva variantes, propriedades, planos de venda e quantidades; remoção e esvaziamento também são versionados.
- Cada loja/cliente tem um estado corrente. `baseVersion` impede sobrescrita concorrente; `mutationId` torna repetições seguras. Diferenças entre dispositivos exigem revisão, sem somar quantidades automaticamente.
- O vencimento é 90 dias após a última alteração real dos itens/quantidades. Leituras, login, logout, inatividade e recuperação idêntica não renovam nem encurtam o prazo.
- O painel `/app/carrinhos` usa `authenticate.admin` e isolamento por `session.shop`. Não exige uma sessão ativa do cliente, vínculo B2B atual ou as flags de salvamento/recuperação. Carrinhos inativos permanecem consultáveis até o fim da retenção.
- Busca inclui ID do cliente, nome, empresa e SKU. Filtros, detalhes, paginação e subtotais Brasil/China foram reaproveitados. `INST` identifica China; SKU vazio permanece sem classificação.
- No modo apenas administrativo não há mutação Ajax feita pela persistência, nem escrita de atributos no carrinho/checkout. As vinculações já previstas são mantidas internamente no banco.
- Um navegador vazio retornando com recuperação desligada preserva o registro salvo. Esvaziamento voluntário observado é salvo normalmente.

Os valores são estimativas da Admin API em BRL, sem frete. A API Admin é usada para enriquecer produtos e cliente; falhas dessa API podem adiar o salvamento, com nova tentativa na próxima alteração, retorno de rede ou foco da página. Conteúdo idêntico reutiliza os dados já enriquecidos, sem consulta Admin adicional. Preços finais e disponibilidade continuam sob responsabilidade da Shopify. O estado do carrinho Ajax não é acessível ao servidor sem o embed: alterações numa página onde ele não carrega não podem ser capturadas por este mecanismo.

## Recuperação B2B independente

`OCEAN_CART_RESTORE_ENABLED=false` é o padrão. Essa flag não bloqueia gravação nem consulta administrativa. O checkbox de recuperação no embed também é independente, e o tema só sinaliza recuperação com cliente B2B e unidade selecionada pelos objetos nativos Shopify.

A operação `recover` verifica no servidor o cliente assinado e as permissões de unidade por `Customer.companyContactProfiles.roleAssignments`. O ID enviado pelo navegador é comparado ao vínculo retornado pelo Admin; o atributo Liquid não é tratado como prova de autorização. Falha da consulta ou ausência do vínculo impede somente a recuperação.

A Shopify aplica preços, disponibilidade e contexto nativo usando a Ajax Cart API. Não são emitidas mutações Admin de estoque, pedidos, frete ou checkout. A verificação B2B e a versão são repetidas a cada dez linhas. A consulta cobre até 250 atribuições por perfil; se uma unidade não estiver nesse conjunto, a recuperação é negada de forma conservadora.

A recuperação reutiliza a proteção contra ressuscitar um carrinho convertido. Por isso, só é anunciada pelo backend se a flag de recuperação, o webhook de pedidos homologado e o escopo `read_orders` estiverem disponíveis. Esses requisitos são exclusivos da recuperação. Sem eles, o salvamento administrativo funciona normalmente. A etapa de vinculação privada já existente fica restrita à recuperação habilitada e não é usada no modo administrativo.

Recuperação parcial por estoque ou erro preserva a versão salva e solicita revisão. O cliente pode confirmar o estado atual para salvá-lo. Não se deve homologar recuperação sem testar o drawer do tema e a identificação do pedido real. Se houver incompatibilidade, manter essa flag e seu checkbox desligados e homologar o salvamento sozinho.

## Infraestrutura existente e pacote de revisão

Consulta somente de leitura ao Railway confirmou o projeto `motivated-determination`, com um único ambiente `production`, serviço `ocean-activity-app` e PostgreSQL 18. O app e o banco estão em execução. Não foi encontrado ambiente de staging nesse projeto.

A cópia local `../ocean-activity-railway-joias` contém o runtime Express, os scripts `railway:build`/`railway:start`, o schema PostgreSQL e a migration inicial `00000000000000_ocean_joias_init`. Essa baseline foi reaproveitada byte a byte em `prisma/production/migrations`. A migration nova cria somente as tabelas de carrinhos e índices. Os schemas SQLite e PostgreSQL permanecem separados.

O preparador `npm run cart:prepare-homologation` gera apenas uma cópia local em `/tmp`, a partir da estrutura Railway existente. Preserva por checksum o Pixel, a identificação existente, a ingestão, o servidor, Dockerfile, lockfile, configuração Shopify e baseline. Adiciona os módulos/rotas de carrinhos, os links no painel, os arquivos novos do embed, os modelos e a migration aditiva. Não copia `.env`, credenciais, vínculo Railway, dependências, bancos locais ou histórico Git. O arquivo `HOMOLOGACAO.json` identifica a cópia; todas as flags são propostas desligadas e a allowlist é vazia. O runtime, o app e o App Proxy existentes são reutilizados; não há criação de ambiente, serviço ou instância.

Não há polling de 15 segundos. Leitura de carrinho vigente executa somente SELECT. Quando o conteúdo do navegador já corresponde ao salvo, o modo administrativo não chama `write`, não cria recibo e não atualiza vínculos. Alteração observada pode enviar diretamente a versão conhecida, preservando o CAS no servidor; isso evita uma leitura remota adicional por edição. O enriquecimento Admin é reutilizado quando o conteúdo é idêntico. Os testes instrumentam SQL para verificar a ausência de gravações em sincronizações repetidas.

Privacidade e purge foram preservados. `npm run cart:purge` elimina dados vencidos e deve usar o agendador existente no ambiente homologado. Não foi alterado ou criado workflow remoto. Os webhooks de privacidade propostos continuam fora da configuração ativa até a preparação do ambiente de teste.

## Homologação e limites reais

A orientação atual é homologar na loja oficial, com tema não publicado e somente clientes fictícios autorizados pelo backend, reutilizando toda a infraestrutura. Nenhuma loja, ambiente, serviço ou instância nova foi criada. O PostgreSQL isolado usado nos testes é um processo temporário local, encerrado no fim da suíte.

O tema não publicado não isola o backend: disponibilizar o código no app atual e acrescentar tabelas no banco atual continua sendo uma alteração de produção. O deploy e a migration remota aguardam autorização explícita, após revisão do procedimento e riscos em `HOMOLOGACAO.md`. Até lá não é possível comprovar homologação real na loja.

Antes de implantar, conferir o histórico `_prisma_migrations` e o backup pelo processo existente. Somente a migration de carrinhos deve estar pendente no banco já inicializado. Não usar SQLite, `db push`, reset ou uma nova baseline no banco existente. O pacote mantém a migration inicial original e o processo Railway atual.

O salvamento usa a instalação/sessão e os escopos atuais do app. A recuperação só será ligada se a autorização B2B e a identificação de pedidos forem compatíveis e homologadas; sua ausência não bloqueia o salvamento. Nenhum escopo ou webhook foi alterado nesta etapa. Clientes/produtos fictícios na loja atual ainda precisam ser definidos pelo processo de homologação; não foram criados remotamente.

Não foram modificados cadastro B2B, autorização/expiração do catálogo, workflows, frete, pedido mínimo, estoque, checkout ou arquivos do Pixel. Ver `HOMOLOGACAO.md` e `TESTES.md` para procedimentos e evidências.

## Referências oficiais consultadas com o Shopify AI Toolkit

- [Autenticação de App Proxies](https://shopify.dev/docs/apps/build/online-store/app-proxies/authenticate-app-proxies).
- [B2B em temas e unidade atual](https://shopify.dev/docs/storefronts/themes/pricing-payments/b2b).
- [Atribuições B2B no Admin 2026-07](https://shopify.dev/docs/api/admin-graphql/2026-07/objects/CompanyContactRoleAssignment).
- [Ajax Cart API](https://shopify.dev/docs/api/ajax/reference/cart).
