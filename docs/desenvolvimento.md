# Desenvolvimento local

[Índice](README.md) · [Configuração](configuracao.md) · [Operação](operacao.md)

## Pré-requisitos

- Node.js compatível com `engines.node` (`>=22.12`) e npm.
- Shopify CLI no host, acesso autorizado ao aplicativo e a uma loja de desenvolvimento para testar a integração.
- Binários PostgreSQL locais somente para a suíte `test:postgres`; o runner utiliza a versão disponível em `CART_TEST_PG_BIN`, com padrão de caminho para PostgreSQL 18.
- Playwright existente no ambiente somente para testes/capturas de navegador. Ele não foi acrescentado às dependências do aplicativo.

O repositório possui `package-lock.json`; utilize `npm ci` para instalação reproduzível. Não há necessidade de recriar o aplicativo com `shopify app init`.

## Preparar o ambiente

Na raiz do projeto:

```bash
npm ci
cp docs/environment.example .env
```

Preencha os placeholders com a configuração **de desenvolvimento** e confira [variáveis e escopos](configuracao.md). O arquivo `.env` é ignorado pelo Git. Não copie tokens de sessões ou credenciais de produção para fixtures.

O exemplo deixa ingestão, identidade, carrinhos e rascunhos explicitamente desativados. Sua ativação para testes é uma decisão de configuração do ambiente correto, não um requisito para renderizar a documentação.

## Banco e migrations

### SQLite da raiz

[`prisma/schema.prisma`](../prisma/schema.prisma) contém `provider = "sqlite"` e `url = "file:dev.sqlite"`. O arquivo é relativo ao schema: `prisma/dev.sqlite`.

```bash
# Comando agregado existente: generate + migrate deploy
npm run setup

# Equivalentes separados, quando necessário
npm run prisma -- generate
npm run prisma -- migrate deploy

# Inspeção do estado das migrations
npm run prisma -- migrate status
```

Esses comandos alteram o banco local configurado. Não foram executados durante a criação desta documentação. Não usar `migrate reset` como procedimento de atualização de uma instalação com dados.

### PostgreSQL

O schema e o histórico próprios estão em `prisma/production/`. Para um banco PostgreSQL **local isolado**, com `DATABASE_URL` fornecida ao processo pelo ambiente privado:

```bash
npm run prisma -- validate --schema prisma/production/schema.prisma
npm run prisma -- migrate status --schema prisma/production/schema.prisma
npm run prisma -- migrate deploy --schema prisma/production/schema.prisma
```

O provider determina o cliente gerado. Gerar o cliente com um schema PostgreSQL no mesmo `node_modules` usado pelo SQLite troca a configuração desse cliente; para experimentar o runtime completo, use uma cópia isolada com suas próprias dependências. O runner PostgreSQL já gera um cliente separado na área de cache.

Não copie SQL de migrations SQLite para um banco PostgreSQL. O pacote de produção mantém sua baseline e seus checksums próprios, conforme [Operação](operacao.md).

## Iniciar o aplicativo

Depois de conferir que `shopify.app.toml` aponta para o aplicativo de desenvolvimento:

```bash
npm run dev -- --config shopify.app.toml
```

O script executa `shopify app dev`. Os comandos de `shopify.web.toml` geram o cliente Prisma, aplicam as migrations locais e iniciam o servidor React Router/Vite. O CLI pode autenticar, criar o túnel de desenvolvimento e atualizar URLs; por isso a seleção da configuração importa.

Para um build local já configurado:

```bash
npm run build
npm run start
```

`start` usa `react-router-serve`. Ele não reproduz o servidor Express que trata o preflight do Pixel em produção. Uma tela local funcionando não comprova o fluxo CORS da instalação publicada.

`npm run docker-start` também existe, mas executa `setup` antes de `start`. Não é um comando neutro para um banco com dados e não é o comando de inicialização configurado no Railway publicado.

<a id="testes-e-verificacoes"></a>

## Testes e verificações

| Comando existente na raiz                     | Efeito / dependências                                                                                                                                                        |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                                    | Empacota `tests/cart.test.ts` com esbuild e executa `node:test`; SQLite temporário por padrão.                                                                               |
| `npm run test:postgres`                       | Inicializa PostgreSQL local por socket, restaura/aplica migrations de teste, gera cliente isolado e executa a suíte. Não usa `DATABASE_URL` de produção como destino padrão. |
| `npm run lint`                                | ESLint do repositório, com `.gitignore` e cache em `node_modules/.cache`.                                                                                                    |
| `npm run typecheck`                           | `react-router typegen` e `tsc --noEmit`.                                                                                                                                     |
| `npm run build`                               | Build React Router/Vite para cliente e servidor.                                                                                                                             |
| `npx --no-install react-router routes --json` | Inspeção da árvore real de rotas, sem iniciar a loja.                                                                                                                        |

Os overrides `CART_TEST_DATABASE_URL` e `CART_TEST_CLIENT` são destinados aos runners. Antes de testar, confirme que não foram herdados apontando para um ambiente com dados. Os testes criam e removem registros em suas bases de teste; não os execute contra produção.

### Cobertura funcional registrada

As 80 regressões registradas incluem isolamento B2B, assinatura de App Proxy, normalização de itens, concorrência e versionamento, retenção de sete dias, classificação por SKU, controles de armazenamento, ingestão, consultas administrativas e fluxo de rascunho. A paginação da lista completa de produtos também está coberta.

A publicação de 08/12/2026 registra 80 aprovações em SQLite e 80 no pacote PostgreSQL, além de build, tipos, lint do escopo alterado e 18 auditorias automáticas de acessibilidade. Isso não constitui cobertura de 100% do código nem homologação manual de todos os fluxos no Admin.

O workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) é herdado: instala dependências, gera/valida Prisma, verifica tipos, roda lint e build. Ele não chama `npm test` nem `test:postgres`. Não exibir status de regressão automática no GitHub sem configurar e verificar esse comportamento.

### Testes de navegador existentes

```bash
# OCEAN_TEST_PLAYWRIGHT deve apontar para uma instalação existente
node scripts/test-origin-browser.mjs
node scripts/test-draft-browser.mjs
```

Esses scripts usam servidores/fixtures locais e gravam evidências no diretório histórico configurado no código. O teste visual `scripts/test-ocean-browser.mjs` possui prévia e dependências de ambiente adicionais, incluindo axe-core. Não presumir que as ferramentas temporárias de uma sessão anterior continuam instaladas.

Para imagens novas e seguras de documentação, use o [gerador de capturas sintéticas](screenshots/README.md#reproduzir-as-capturas), que não abre banco nem restaura backups.

## Ferramentas de manutenção não são comandos de desenvolvimento

`cart:purge` remove dados vencidos do banco que o processo estiver usando. As rotinas `cart:refresh-companies` e `cart:refresh-origins` possuem modo de diagnóstico e modo de aplicação. Consulte [Manutenção](operacao.md#rotinas-de-manutencao) antes de executá-las.

`cart:prepare-homologation` é um preparador histórico que presume uma baseline sem carrinhos e pontos de integração antigos do template. Ele não é um empacotador geral da versão atual e não deve ser usado como pipeline vigente de deploy.

## Diagnóstico rápido

| Sintoma                                 | Verificação                                                                                                                         |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Tabela ausente no SQLite                | Conferir o schema, o arquivo local e `prisma migrate status`; aplicar somente migrations do provider correto.                       |
| Ficha mostra a lista de clientes        | Conferir a árvore de rotas: os arquivos com `_` mantêm as páginas de detalhes fora do aninhamento da lista sem `Outlet`.            |
| Nomes/imagens indisponíveis             | Os loaders possuem fallback para falha na Admin API; conferir sessão, escopos e disponibilidade sem presumir ausência de atividade. |
| Botão de rascunho indisponível          | Conferir flag, escopo da sessão, token online do funcionário, permissão nativa e situação do carrinho.                              |
| Erro de medição no SQLite               | O medidor físico de produção usa funções PostgreSQL. A suíte injeta medição de teste; o SQLite não substitui esse runtime.          |
| API indica `ready`, mas Pixel não envia | Verificar consentimento, configuração do Pixel, origem, preflight e flags. O GET de saúde sozinho não valida ingestão.              |
