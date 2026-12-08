# Implantação, manutenção e continuidade

[Índice](README.md) · [Configuração](configuracao.md) · [Segurança e dados](seguranca-e-dados.md)

Os comandos abaixo são procedimentos para uma manutenção **autorizada**, não ações executadas durante a escrita da documentação. Identificadores e credenciais devem ser obtidos no contexto privado da instalação.

## Infraestrutura e publicação registrada

O registro local de 08/12/2026 comprova um serviço de aplicativo e um PostgreSQL no Railway, no ambiente de produção existente. O backend atende a aplicação incorporada, os endpoints do Pixel e o App Proxy. O monitor e a limpeza de carrinhos reutilizam esse processo, sem serviço adicional de agendamento.

| Registro                                                          | Evidência                                                                                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Publicação da repaginação                                         | Deployment `72adc0d6-1860-4302-b048-37e929d0ee8c`, estado `SUCCESS` na verificação registrada.                                         |
| Versão anterior do backend                                        | `95ea41ab-b72d-4f1d-84bf-d34bf01f4795`.                                                                                                |
| Integridade                                                       | Fonte ativa comparada ao pacote preparado; arquivos operacionais, permissões e registros comerciais preservados na conferência datada. |
| Mudanças de infraestrutura, escopos e migrations nessa publicação | Nenhuma. Não houve deploy de extensões Shopify nessa atualização visual.                                                               |

Consulte o [registro de publicação](visual-review/production-release.json), o [manifesto do pacote](visual-review/release-package.json) e a [integridade dos loaders](visual-review/release-loader-integrity.json). Esta auditoria de documentação não consultou novamente o Railway ou a Shopify; o estado do serviço deve ser conferido em cada manutenção.

## Diferença obrigatória entre raiz e pacote de produção

| Item                  | Raiz de desenvolvimento                    | Pacote publicado auditado                                                  |
| --------------------- | ------------------------------------------ | -------------------------------------------------------------------------- |
| Prisma                | SQLite em `prisma/schema.prisma`           | PostgreSQL em `prisma/schema.prisma`, com a baseline correta da instalação |
| HTTP                  | `react-router-serve` no script `start`     | `server.mjs` com Express e `@react-router/express`                         |
| Preflight do Pixel    | Não reproduz o handler Express de produção | `OPTIONS /api/activity` tratado antes do React Router                      |
| Build                 | `npm run build`                            | `npm run railway:build`: `prisma generate && react-router build`           |
| Inicialização         | `npm run start` ou `docker-start`          | `npm run railway:start`: `prisma migrate deploy && node server.mjs`        |
| Dependências/lockfile | Sem Express declarado diretamente          | Express `5.3.0` e adaptador Express preservados no pacote                  |

**`railway:build`, `railway:start` e `server.mjs` não existem na raiz atual.** Não executar `railway up` diretamente dessa raiz como substituição do runtime publicado. O Dockerfile local também não basta para comprovar equivalência ao serviço PostgreSQL.

O repositório contém os schemas PostgreSQL e registros de publicação, mas não um empacotador atual completo e permanente da release visual. A preparação anterior usou uma cópia da fonte ativa, preservou seu runtime e aplicou arquivos revisados. Essa dependência operacional deve ser mantida explícita até uma futura consolidação de código autorizada; documentação não altera o runtime para eliminar essa diferença.

`cart:prepare-homologation` é um bootstrap histórico com precondições antigas, não o empacotador vigente.

## Preparar uma release

1. Confirmar autorização, projeto, ambiente e serviço de destino. Registrar deployment e imagem ativos como ponto de retorno.
2. Obter e preservar uma cópia exata da fonte e da configuração do runtime existente, além de um backup PostgreSQL privado validável.
3. Preparar um diretório de release separado. Manter `server.mjs`, dependências/lockfile, provider PostgreSQL, migrations e configurações da instalação.
4. Aplicar apenas as mudanças revisadas. Conferir a árvore real de rotas; preservar os `_` da ficha e da lista completa de produtos.
5. Comparar hashes dos arquivos que devem permanecer iguais: Pixel, autenticação, ingestão, App Proxy, serviços comerciais, schema/migrations, servidor e dependências, conforme o escopo.
6. Instalar pelo lockfile e executar as validações no pacote correto, em ambiente isolado. Testes que escrevem dados nunca devem utilizar o banco oficial.
7. Inspecionar o conteúdo enviado. Excluir `.env`, `.shopify`, `.git`, backups, dumps, ZIPs, bases locais, credenciais de ferramentas e evidências com dados pessoais. Não confiar só no `.dockerignore` mínimo da raiz.

No **pacote de produção preparado**, os comandos verificados são:

```bash
npm ci
npm run typecheck
npm run test:postgres
npm run railway:build
```

O script `test` do pacote publicado auditado chama o runner PostgreSQL, enquanto o `test` da raiz chama o runner SQLite. Conferir o `package.json` do diretório em que cada comando será executado.

## Publicar no Railway

Os valores abaixo são placeholders, não credenciais ou IDs reais:

```bash
export OCEAN_RAILWAY_PROJECT="ID_DO_PROJETO_EXISTENTE"
export OCEAN_RAILWAY_APP="ID_DO_SERVICO_APP_EXISTENTE"
export OCEAN_RELEASE_DIR="/caminho/para/pacote-revisado"

railway status --project "$OCEAN_RAILWAY_PROJECT" --environment production --json

cd "$OCEAN_RELEASE_DIR"
railway up \
  --project "$OCEAN_RAILWAY_PROJECT" \
  --environment production \
  --service "$OCEAN_RAILWAY_APP" \
  --detach --json \
  --message "Ocean Activity: descricao da release aprovada"
```

`--detach` confirma o envio e fornece o deployment; não confirma que a versão ficou saudável. Usar IDs explícitos do projeto e serviço existentes evita uma criação ou seleção implícita de infraestrutura.

```bash
railway status --project "$OCEAN_RAILWAY_PROJECT" --environment production --json

railway logs \
  --project "$OCEAN_RAILWAY_PROJECT" \
  --environment production \
  --service "$OCEAN_RAILWAY_APP" \
  --deployment --lines 120 --json ID_DO_DEPLOYMENT
```

Conferir o estado `SUCCESS`, a inicialização do servidor e o resultado de migrations. Na última atualização visual, os logs indicaram que não havia migrations pendentes.

### Verificações posteriores

- Conferir os assets do **build remoto**, incluindo hashes e respostas HTTP; nomes com hash podem diferir dos gerados localmente.
- Consultar `GET /api/activity` e o preflight permitido do Pixel. O primeiro não substitui o segundo.
- Verificar as rejeições de acesso anônimo e inválido sem criar eventos fictícios em produção.
- Quando autorizado, conferir o App Proxy B2B por consultas de leitura e os casos negativos de assinatura/contexto. Não produzir assinaturas no código do storefront nem divulgar o segredo usado pela integração.
- Comparar os registros comerciais e as flags relevantes antes/depois. Crescimento legítimo de eventos deve ser distinguido de perda ou alteração indevida.
- Registrar o alcance da validação: uma conferência HTTP/técnica não é uma sessão manual autenticada de navegação no Admin.

## Publicação Shopify é um processo separado

```bash
# Publica configuração/extensões na Shopify; não publica o servidor Railway.
# Somente quando essa mudança também tiver sido revisada e autorizada:
npm run deploy -- --config ocean-joias-oficial
```

Uma alteração somente da interface hospedada pode exigir apenas o deploy do backend. Preservar IDs/UIDs e escopos quando não fazem parte da mudança. Não acrescentar permissões nem publicar tema para acompanhar uma mudança de README ou CSS.

## Versionamento

O projeto principal não tem `version` semântica declarada. Identifique uma release por data, fonte revisada, hashes, deployment/imagem Railway e, quando houver publicação Shopify, sua versão correspondente.

Registre também o conjunto de verificações e seu resultado. Um commit/tag pode fazer parte do processo de manutenção, mas os arquivos auditados não comprovam autodeploy GitHub configurado nem uma release semântica automática.

## Backup e restauração

Backups contêm dados pessoais e segredos de sessão. Guardá-los fora de artefatos compartilháveis, com diretório privado e arquivos restritos. Não copiar seus conteúdos para logs ou README.

Em um contexto PostgreSQL autorizado, com as variáveis `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, SSL e autenticação fornecidas por meio privado:

```bash
umask 077
export OCEAN_BACKUP_DIR="/caminho/privado/backup-datado"
mkdir -p "$OCEAN_BACKUP_DIR"
pg_dump --format=custom --no-owner --no-acl \
  --file "$OCEAN_BACKUP_DIR/postgres.dump"

pg_restore --list "$OCEAN_BACKUP_DIR/postgres.dump"
sha256sum "$OCEAN_BACKUP_DIR/postgres.dump"
```

Na infraestrutura existente, o dump também pode ser obtido por SSH autorizado no próprio serviço PostgreSQL, sem criar um endpoint público. O operador precisa usar a conexão e os binários compatíveis com o servidor; não imprimir variáveis privadas para descobrir a senha.

Arquivar a fonte de runtime separadamente, excluindo credenciais e dependências geradas. Um backup de banco não substitui a cópia de `server.mjs`, pacote, lockfile e migrations da versão publicada.

### Ensaiar restauração somente em destino isolado

Prepare uma instância local dedicada e use uma base nova. Os comandos abaixo pressupõem um contexto de autenticação **local**, sem variáveis herdadas da produção:

```bash
createdb --host 127.0.0.1 --port 5432 ocean_restore_local
pg_restore --host 127.0.0.1 --port 5432 \
  --dbname ocean_restore_local \
  --exit-on-error --no-owner --no-acl \
  "$OCEAN_BACKUP_DIR/postgres.dump"
```

Conferir tabelas, contagens, checksums de migrations e dados preservados, inclusive as estruturas do Pixel. Se houver migrations novas, ensaiá-las nessa cópia antes de produção. A mera listagem do dump confirma que ele é legível, não que o ensaio completo de restauração foi aprovado.

Nunca restaurar automaticamente um dump antigo sobre uma produção que já recebeu novos eventos ou carrinhos. Recuperação de desastre exige decisão explícita sobre a janela de dados.

## Rollback

1. Avaliar e, se necessário, pausar novas operações comerciais pelo controle apropriado.
2. Reimplantar a imagem/fonte anterior no mesmo serviço, preservando as variáveis e o PostgreSQL atual.
3. Se a alteração também publicou extensões/configuração Shopify, tratar seu retorno separadamente, usando a versão registrada e a autorização adequada.
4. Não executar reset de schema, `DROP`, limpeza de sessões ou restauração geral como atalho para um rollback visual.
5. Conferir saúde, CORS, permissões e integridade antes de retomar o fluxo.

Criações de rascunho em andamento precisam ser reconciliadas antes de repetir uma operação. Reverter o backend não apaga um rascunho já criado na Shopify.

<a id="desativacao-emergencial"></a>

## Desativação emergencial

| Objetivo                                                | Controle atual                                                   | Efeito                                                                                                                                                                            |
| ------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interromper o acesso público ao salvamento de carrinhos | Botão **Desativar novos salvamentos** em Carrinhos/Configurações | Persiste a pausa por loja, sem reiniciar o aplicativo. O Proxy de carrinhos verifica o controle também antes da leitura pública. Consultas administrativas continuam disponíveis. |
| Desabilitar carrinhos no backend                        | `OCEAN_CART_ENABLED=false` no runtime                            | Requer aplicar a configuração do processo; não apagar dados existentes.                                                                                                           |
| Interromper operações de rascunho                       | `OCEAN_CART_DRAFT_ENABLED=false`                                 | Independente da pausa de carrinhos; chamada externa já enviada pode concluir e precisa ser verificada.                                                                            |
| Interromper ingestão de atividades                      | `OCEAN_INGESTION_ENABLED=false`                                  | Afeta o Pixel; não usar como substituição da pausa comercial.                                                                                                                     |
| Interromper emissão de identidade                       | `OCEAN_PROXY_ENABLED=false`                                      | Afeta grants; não equivale à exclusão dos registros nem à pausa do carrinho.                                                                                                      |

Para retomar carrinhos, o backend precisa permitir o recurso e o controle deve aprovar a medição atual de armazenamento. Não manipular diretamente a linha do banco para contornar uma interrupção preventiva.

<a id="armazenamento-e-monitoramento"></a>

## Armazenamento e monitoramento

O painel mostra a medição preventiva quando disponível. O monitor roda a cada minuto no processo de produção. O algoritmo considera bancos PostgreSQL, WAL e reserva de 64 MiB; não representa somente dados comerciais.

| Limite                                         | Ação implementada                                        |
| ---------------------------------------------- | -------------------------------------------------------- |
| 300 MB decimais                                | Registrar alerta preventivo e sinalizar o controle.      |
| 350 MB decimais, incluindo projeção da escrita | Interromper operações protegidas e persistir o bloqueio. |

Os números não são a franquia contratada nem uma previsão de custo. O crescimento de eventos e grants do Pixel continua sendo relevante; a limpeza comercial não os remove. Não há dashboard externo de observabilidade ou alertas por mensagem comprovados no código.

<a id="rotinas-de-manutencao"></a>

## Rotinas de manutenção

Executar somente no diretório/schema e ambiente pretendidos. Os scripts utilizam a configuração do processo; não são gestores de segredos.

```bash
# Diagnósticos: não aplicar alterações nas linhas
npm run cart:refresh-origins -- --dry-run
npm run cart:refresh-companies -- --dry-run

# Somente depois de revisar o diagnóstico e obter autorização da operação
npm run cart:refresh-origins -- --apply
npm run cart:refresh-companies -- --apply

# Remoção efetiva de dados comerciais vencidos no banco configurado
npm run cart:purge
```

A correção empresarial pode consultar a Admin API mesmo em modo de diagnóstico. Ambiguidades e colisões devem ser resolvidas preservando registros, nunca misturando compradores/locais. A rotina de origem usa o SKU canônico e não deve ser usada para alterar catálogo, estoque ou preço.

A limpeza automática inicial/horária usa `CartStore.purge`; não há necessidade de contratar outro serviço para essa tarefa. A atividade do processo precisa ser monitorada: se ele estiver parado, esse agendamento interno também estará.

## Acessos temporários e artefatos

Se uma manutenção exigir chave SSH temporária, registrar somente a chave pública, restringir seu uso ao necessário e revogá-la ao concluir. O registro da última publicação confirma essa revogação; não há chave privada de exemplo nesta documentação.

Os diretórios `.env`, backups e ferramentas privadas não devem entrar no upload. A regra `.gitignore` atual não ignora genericamente todos os tipos de backup: a proteção depende também de revisão de conteúdo, permissões e exclusões explícitas no pacote.
