<p align="center">
  <img src="docs/assets/header.svg" alt="Ocean Semijoias — documentação técnica de uso privado" width="100%">
</p>

<h1 align="center">OCEAN ACTIVITY</h1>
<p align="center"><strong>Plataforma de inteligência comercial e monitoramento B2B.</strong></p>
<p align="center">Atividades, compradores, empresas e carrinhos conectados à operação comercial da Ocean Semijoias na Shopify.</p>

<p align="center">
  <a href="docs/arquitetura.md#stack-e-versoes"><img src="docs/assets/badges/node.svg" alt="Node.js: requisito mínimo 22.12"></a>
  <a href="docs/arquitetura.md#stack-e-versoes"><img src="docs/assets/badges/react.svg" alt="React 18.3.1 no lockfile"></a>
  <a href="docs/arquitetura.md#stack-e-versoes"><img src="docs/assets/badges/typescript.svg" alt="TypeScript 5.9.3 no lockfile"></a>
  <a href="docs/auditoria-documentacao.md#evidencias-de-validacao"><img src="docs/assets/badges/tests.svg" alt="Evidência de 08/12/2026: 80 testes em SQLite e 80 em PostgreSQL"></a>
</p>

<p align="center">
  <a href="#inicio-rapido">Começar</a> ·
  <a href="#interfaces">Interfaces</a> ·
  <a href="docs/arquitetura.md">Arquitetura</a> ·
  <a href="docs/operacao.md">Operação e deploy</a> ·
  <a href="docs/README.md">Documentação completa</a>
</p>

> **Repositório privado · documentação auditada em 08/12/2026.** As versões vêm dos arquivos locais; os resultados de testes são evidências datadas, não um indicador de CI em tempo real. Nenhum dado de cliente foi utilizado na galeria deste README.

## Sumário

- [Visão geral](#visao-geral)
- [Funcionalidades implementadas](#funcionalidades)
- [Galeria de interfaces](#interfaces)
- [Arquitetura](#arquitetura)
- [Stack e organização](#stack-e-organizacao)
- [Desenvolvimento local](#inicio-rapido)
- [Testes e qualidade](#testes-e-qualidade)
- [Implantação e manutenção](#implantacao-e-manutencao)
- [Documentação e histórico](#documentacao-e-historico)

<a id="visao-geral"></a>

## Visão geral

O Ocean Activity reúne sinais de navegação e interesse comercial dos compradores da Ocean Semijoias. A equipe consulta atividades verificadas, acompanha empresas B2B e seus compradores, analisa carrinhos salvos e prepara pedidos de rascunho na Shopify com revisão humana.

O painel é uma aplicação incorporada ao Shopify Admin. O Web Pixel registra os eventos suportados; a Theme App Extension participa da identificação do comprador e do acompanhamento do carrinho nativo. O backend valida identidade e contexto empresarial, mantém os registros e consulta a Admin GraphQL API com as permissões existentes.

A plataforma apoia o atendimento comercial sem transformar uma visualização em venda nem presumir que um pedido de rascunho foi concluído. Os valores de carrinhos são estimativas; preços B2B e demais condições são conferidos no fluxo nativo de rascunhos.

<a id="funcionalidades"></a>

## Funcionalidades implementadas

| Seção                    | O que a implementação oferece                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Painel**               | Indicadores, evolução diária, distribuição por evento, últimas atividades e clientes com mais interações no recorte de até 100 registros recentes. |
| **Carrinhos**            | Lista agrupada por empresa, comprador e local B2B; filtros, paginação, itens, quantidades, origem, valores estimados e vencimento.                 |
| **Atividades**           | Histórico de visitas a páginas, visualizações de produtos e adições ao carrinho, com busca, filtros e acesso à ficha individual.                   |
| **Clientes monitorados** | Compradores com identidade verificada, vínculos cadastrais B2B, última atividade e contagens de navegação.                                         |
| **Rascunhos**            | Referências locais geradas com sucesso pelo aplicativo, valores conhecidos e acesso ao rascunho nativo e ao carrinho.                              |
| **Configurações**        | Controle de salvamento, pausa administrativa, parâmetros de retenção e limites preventivos de armazenamento.                                       |

### Regras comerciais essenciais

- **Identidade verificada:** informar um `customerId` no navegador não autentica o comprador. A associação dos eventos depende de uma credencial emitida por um App Proxy autenticado pela Shopify.
- **Persistência por sete dias:** inclusões, remoções e mudanças efetivas de quantidade renovam a retenção. Login, visualização, leitura e alterações apenas de apresentação não renovam o prazo.
- **Contexto B2B isolado:** cada combinação de loja, empresa, local e comprador mantém seu próprio carrinho. O backend confirma os vínculos na Shopify.
- **Origem pelo SKU:** prefixo `INST`, ignorando caixa e espaços nas extremidades, identifica China. Os demais SKUs identificam Brasil; SKU ausente permanece com origem não identificada.
- **Rascunho com revisão:** o fluxo valida contexto, produtos, preços B2B, estoque e endereços; exige confirmação explícita e protege contra duplicidade. O filtro Brasil/China é apenas visual: o rascunho considera o carrinho inteiro.
- **Controles independentes:** captura de atividades, emissão de identidade, persistência e geração de rascunhos possuem controles distintos. Pausar carrinhos não equivale a desligar o Pixel.

O Pixel implementa exatamente três eventos de navegação: `page_viewed`, `product_viewed` e `product_added_to_cart`. Recuperação de carrinho entre dispositivos, registro dedicado de login e classificação automática de rascunhos como vendas concluídas não fazem parte do fluxo ativo. O menu possui somente as seis seções acima.

Consulte [limites das consultas e indicadores](docs/arquitetura.md#consultas-e-indicadores) e [segurança e retenção](docs/seguranca-e-dados.md).

<a id="interfaces"></a>

## Galeria de interfaces

Capturas dos **componentes atuais do aplicativo**, renderizados localmente com dados inteiramente sintéticos. Empresas, compradores, identificadores, produtos e valores são exemplos de documentação; não representam clientes ou resultados da operação. O aviso de demonstração aparece em todas as imagens.

### Painel geral

![Painel geral com indicadores e gráficos calculados sobre dados sintéticos](docs/screenshots/01-painel.png)

<details>
<summary><strong>Carrinhos</strong> — indicadores, origens, filtros e lista empresarial</summary>

![Central de carrinhos com empresas e compradores de demonstração](docs/screenshots/02-carrinhos.png)

</details>

<details>
<summary><strong>Detalhes do carrinho</strong> — itens, valores, vencimento e rascunho</summary>

![Detalhes de um carrinho sintético com produtos Brasil e China](docs/screenshots/03-detalhes-carrinho.png)

</details>

<details>
<summary><strong>Atividades</strong> — eventos e filtros de navegação</summary>

![Histórico dos três eventos suportados com dados sintéticos](docs/screenshots/04-atividades.png)

</details>

<details>
<summary><strong>Detalhes do cliente</strong> — histórico individual e vínculos B2B</summary>

![Ficha de uma compradora de exemplo, com linha do tempo e produtos](docs/screenshots/05-detalhes-cliente.png)

</details>

<details>
<summary><strong>Clientes monitorados</strong> — compradores com atividade verificada</summary>

![Lista de clientes monitorados usando identidades de demonstração](docs/screenshots/06-clientes-monitorados.png)

</details>

<details>
<summary><strong>Rascunhos</strong> — referências locais e valores registrados</summary>

![Lista de um rascunho de demonstração, sem presumir conversão em venda](docs/screenshots/07-rascunhos.png)

</details>

<details>
<summary><strong>Configurações</strong> — salvamento, retenção e armazenamento</summary>

![Configurações administrativas em ambiente de demonstração](docs/screenshots/08-configuracoes.png)

</details>

[Ver também as versões para celular e a origem das capturas](docs/screenshots/README.md).

<a id="arquitetura"></a>

## Arquitetura

```mermaid
flowchart LR
  subgraph Shopify[Shopify]
    Loja[Loja B2B]
    Tema[Theme App Extension]
    Pixel[Web Pixel]
    Proxy[App Proxy assinado]
    Admin[Painel no Shopify Admin]
    API[Admin GraphQL API]
  end
  subgraph Railway[Railway - infraestrutura existente]
    Backend[Backend React Router]
    Banco[(PostgreSQL)]
  end
  Loja --> Tema
  Loja --> Pixel
  Tema -->|Identidade e carrinho| Proxy
  Proxy -->|Assinatura e contexto B2B| Backend
  Backend -->|Grant por resposta do Proxy| Tema
  Tema -->|Grant no sessionStorage| Pixel
  Pixel -->|Eventos por HTTPS| Backend
  Admin -->|Sessao administrativa e App Bridge| Backend
  Backend -->|Clientes, empresas, produtos e rascunhos| API
  Backend <-->|Prisma| Banco
```

O diagrama representa componentes lógicos. O painel e o backend pertencem ao mesmo aplicativo; não há um serviço separado de gráficos, uma fila externa ou um banco exclusivo para o Pixel.

Responsabilidades, fluxos, endpoints e modelo de dados estão em [Arquitetura](docs/arquitetura.md).

<a id="stack-e-organizacao"></a>

## Stack e organização

| Camada            | Tecnologia verificada                                                            |
| ----------------- | -------------------------------------------------------------------------------- |
| Runtime           | Node.js `>=22.12`; imagem de produção baseada em Node 22 Alpine                  |
| Interface         | React `18.3.1`, TypeScript `5.9.3`, CSS e SVG; App Bridge React `4.2.13`         |
| Aplicação         | React Router `7.18.2`, integração Shopify React Router `3.0.2`                   |
| Persistência      | Prisma e Prisma Client `6.19.3`; SQLite local e PostgreSQL no pacote de produção |
| Build e qualidade | Vite `6.4.4`, ESLint `8.57.1`, testes com `node:test`                            |
| Extensões         | Web Pixels Extension `2.18.0` e Theme App Extension em Liquid/JavaScript         |

Versões de bibliotecas: resolução do `package-lock.json`, não apenas as faixas declaradas. A [tabela completa](docs/arquitetura.md#stack-e-versoes) distingue dependências locais e o runtime publicado.

```text
app/                  Interface, rotas, autenticação e regras de negócio
  activity/           Consulta e apresentação das atividades
  cart/               Persistência, origem, controles e rascunhos
  routes/             Páginas, endpoints e webhooks
  ui/                 Componentes visuais, navegação e estilos
extensions/           Web Pixel e Theme App Extension
prisma/               Schema e migrations SQLite de desenvolvimento
  production/         Schema e migrations PostgreSQL
scripts/              Testes, prévias e utilitários de manutenção
tests/               Regressões e fixtures isoladas
docs/                Guias, capturas seguras e histórico técnico
referencias/         Direção visual aprovada; não é fonte de dados
backups/             Artefatos operacionais privados; não distribuir
```

<a id="inicio-rapido"></a>

## Desenvolvimento local

Requer Node compatível, npm e Shopify CLI disponível no host. Para a integração incorporada, utilize um aplicativo e uma loja de desenvolvimento autorizados.

```bash
# Instalar as versões resolvidas pelo lockfile
npm ci

# Criar um arquivo local e preencher somente valores do ambiente de desenvolvimento
cp docs/environment.example .env

# Gerar o cliente Prisma e aplicar as migrations no SQLite local
npm run setup

# Confirmar antes que esta configuração pertence ao aplicativo de desenvolvimento
npm run dev -- --config shopify.app.toml
```

**Desenvolvimento e produção têm empacotamentos diferentes.** O schema da raiz aponta para `prisma/dev.sqlite`. O serviço publicado usa PostgreSQL, Express e scripts de runtime que não estão no `package.json` da raiz. Executar `npm run deploy` publica uma versão/configuração na Shopify; não publica o backend no Railway.

Siga [Desenvolvimento local](docs/desenvolvimento.md) e [Configuração](docs/configuracao.md) antes de operar uma instalação existente. O template anterior foi [preservado no histórico](docs/archive/README-template-shopify.md).

<a id="testes-e-qualidade"></a>

## Testes e qualidade

```bash
npm test                # Suíte com SQLite temporário por padrão
npm run test:postgres   # PostgreSQL local isolado; requer binários PostgreSQL
npm run lint            # ESLint do repositório, conforme .gitignore
npm run typecheck       # Geração de tipos de rotas e TypeScript
npm run build           # Build React Router/Vite
```

As evidências da publicação de **08/12/2026** registram **80 testes aprovados em SQLite e 80 em PostgreSQL**, além de build, tipos, lint do escopo alterado e 18 auditorias automáticas de acessibilidade. A auditoria desta documentação não repetiu testes que escrevem em bancos nem consultou produção. O workflow herdado de CI não executa a suíte de carrinhos; o badge não representa esse workflow.

Veja [escopo das validações e reprodução](docs/desenvolvimento.md#testes-e-verificacoes) e [evidências auditadas](docs/auditoria-documentacao.md#evidencias-de-validacao).

<a id="implantacao-e-manutencao"></a>

## Implantação e manutenção

O backend utiliza o serviço Railway existente e seu PostgreSQL. A publicação documentada mais recente, em 08/12/2026, preservou o Pixel, as permissões, o servidor HTTP e os dados comerciais existentes.

O [guia de operação](docs/operacao.md) descreve preparação do pacote correto, deploy, verificação, backup, restauração isolada, rollback, desativação emergencial e manutenção. Novas publicações exigem autorização operacional; este README não executa nenhuma dessas ações.

| Necessidade                                     | Referência                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------------- |
| Variáveis, escopos e configurações Shopify      | [Configuração](docs/configuracao.md)                                             |
| Retenção, identidade, idempotência e isolamento | [Segurança e dados](docs/seguranca-e-dados.md)                                   |
| Alerta de 300 MB e interrupção de 350 MB        | [Monitoramento do armazenamento](docs/operacao.md#armazenamento-e-monitoramento) |
| Pausa de salvamentos e geração de rascunhos     | [Desativação emergencial](docs/operacao.md#desativacao-emergencial)              |
| Evidência datada do último deploy               | [Registro de publicação](docs/visual-review/production-release.json)             |

<a id="documentacao-e-historico"></a>

## Documentação e histórico

Use o [índice de documentação](docs/README.md) para navegar pelos guias atuais e localizar o histórico. Os relatórios anteriores foram preservados; regras antigas de piloto, recuperação ou retenção devem ser interpretadas pela data de cada publicação.

Este é um repositório de uso privado, com `private: true` no npm. O arquivo [LICENSE.md](LICENSE.md) mantém o texto de licença herdado do template; esta documentação não o substitui. Contribuições técnicas devem seguir [AGENTS.md](AGENTS.md), inclusive o uso do Shopify AI Toolkit no host para trabalho de plataforma.
