# Auditoria da documentação

[Índice](README.md) · [README principal](../README.md)

**Data:** 08/12/2026. **Escopo:** documentação da implementação e das evidências locais existentes. Nenhuma consulta a produção, alteração de banco, publicação, mudança de escopo ou instalação de dependência foi executada nesta etapa.

## Fontes verificadas

| Fonte                                                    | Informação documentada                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `package.json` e `package-lock.json`                     | Scripts reais, requisito de Node, ausência de versão semântica e versões resolvidas.       |
| `app/routes.ts` e `app/routes/`                          | Menu, URLs, loaders/actions, autenticação e particularidades de aninhamento.               |
| `app/activity/` e `app/ui/`                              | Indicadores, limites do recorte, gráficos e componentes visuais.                           |
| `app/cart/`                                              | Contexto B2B, retenção, origem, versionamento, idempotência, armazenamento e rascunhos.    |
| Schemas e migrations em `prisma/` e `prisma/production/` | Providers, modelos, chaves, relação de rascunhos e separação dos históricos de migrations. |
| Configurações `shopify.app*.toml` e extensões            | Escopos declarados, versões de API, App Proxy, Pixel e embeds.                             |
| `scripts/`, `tests/`, `shopify.web.toml` e CI            | Comandos de desenvolvimento/manutenção e alcance das ferramentas de teste.                 |
| `docs/visual-review/`                                    | Evidências datadas da publicação, runtime preservado e validações anteriores.              |
| Histórico `docs/cart-persistence/`                       | Evolução das regras e distinção entre propostas, piloto e fluxos ativos.                   |

Uma cópia já existente do pacote de release, disponível localmente durante a auditoria, permitiu conferir os scripts `railway:build`/`railway:start`, o servidor Express e a diferença do lockfile publicado. Não foi feita nova conexão ao Railway para produzir essas informações. As evidências permanentes estão no [manifesto de release](visual-review/release-package.json) e no [registro de publicação](visual-review/production-release.json).

## Achados importantes incorporados aos guias

1. A raiz usa SQLite; o runtime publicado usa PostgreSQL e um servidor HTTP próprio. Os scripts Railway não existem no pacote da raiz.
2. O menu implementado tem seis seções. A rota adicional do template não é um destino do menu.
3. O Pixel captura três eventos de navegação. O evento técnico de Proxy não é login nem indicador comercial.
4. Painel/Atividades têm recorte de até 100 eventos; outros filtros e métricas possuem universos distintos, documentados por tela.
5. A retenção de sete dias não expurga eventos do Pixel, sessões e todos os grants do banco.
6. A origem vem do prefixo do SKU, sem inferência pelo título ou metadado antigo.
7. A geração de rascunho exige revisão e token online individual; resultado incerto não autoriza recriação automática.
8. As tabelas históricas de recuperação/pedidos não comprovam funcionalidades ativas desses fluxos.
9. Handlers de privacidade existem, mas o arquivo de tópicos propostos não comprova sua inscrição na instalação oficial.
10. O workflow de CI herdado não executa a suíte funcional de carrinhos. Não foi criado um badge dinâmico de CI.

## Identidade visual e privacidade

Não foi localizado um arquivo oficial de logo da Ocean na árvore do projeto inspecionada. O cabeçalho usa uma faixa gráfica de documentação e o nome em texto; não apresenta um símbolo inventado como logo oficial. O desenho presente nas screenshots é o da própria interface existente.

Os badges são arquivos SVG locais e estáticos. Node corresponde ao requisito declarado; React/TypeScript ao lockfile; o badge de testes remete à evidência datada abaixo. Não há badge de uptime, cobertura percentual ou métricas de negócio presumidas.

As 16 imagens novas de `screenshots/` foram geradas com os componentes reais e fixtures sintéticas, sem acesso a banco ou produção, sem requisições externas e sem erros de navegador. O [manifesto das capturas](screenshots/manifest.json) registra essa origem. Os números ilustrados não são apresentados como indicadores reais da operação.

<a id="evidencias-de-validacao"></a>

## Evidências de validação

| Evidência existente                                                                                                 | Resultado registrado em 08/12/2026                                          | Limite da afirmação                                                    |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [`checks/sqlite-regression.tap`](visual-review/checks/sqlite-regression.tap)                                        | 80 aprovados, zero falhas.                                                  | Execução registrada, não repetida na escrita da documentação.          |
| [`checks/postgres-regression.txt`](visual-review/checks/postgres-regression.txt)                                    | 80 aprovados, zero falhas no pacote preparado.                              | Banco temporário local; não é teste de escrita em produção.            |
| [`checks/typecheck.txt`](visual-review/checks/typecheck.txt) e [`checks/build.txt`](visual-review/checks/build.txt) | Tipos e build aprovados na publicação registrada.                           | Não comprova todos os ambientes possíveis de desenvolvimento.          |
| [`production-release.json`](visual-review/production-release.json)                                                  | Lint do escopo, saúde, assets, App Proxy e integridade registrados.         | Não equivale a uma sessão manual autenticada no Admin nesta auditoria. |
| [`accessibility-results.json`](visual-review/accessibility-results.json)                                            | 18 auditorias automáticas, sem violações detectadas no conjunto registrado. | Não é certificação nem substitui avaliação manual completa.            |

O trabalho atual validou a documentação, seus links/imagens e a preservação de arquivos. O resultado está em [`validacao-documentacao.json`](validacao-documentacao.json). Não há justificativa para executar migrations, testes que escrevem em bancos ou um deploy por uma mudança de README.

## Histórico e materiais restritos

O README original foi preservado integralmente em [`archive/README-template-shopify.md`](archive/README-template-shopify.md). Os documentos existentes de implantação, retenção, origem e rascunhos continuam nos mesmos locais.

Esses relatórios antigos podem conter dados pessoais e detalhes de instalações reais; sua preservação não os torna apropriados para distribuição pública. O novo texto não transcreve tokens, credenciais ou dados pessoais dos compradores. A galeria nova é independente desse material.

Documentos antigos com retenção de 90 dias, piloto restrito ou recuperação descrevem etapas anteriores. Os guias atuais foram escritos a partir do código ativo, sem alterar ou apagar o registro histórico.
