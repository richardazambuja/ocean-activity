# Documentação do Ocean Activity

[Voltar ao README principal](../README.md)

Documentação em português brasileiro, auditada contra o código e os registros locais em **08/12/2026**. O objetivo é permitir desenvolvimento e manutenção sem confundir o ambiente local com o pacote publicado.

## Guias atuais

| Documento                                              | Conteúdo                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| [Arquitetura](arquitetura.md)                          | Stack resolvida, componentes, fluxo dos dados, rotas, modelo de dados e limites dos indicadores. |
| [Configuração](configuracao.md)                        | Aplicativos Shopify, versões de API, escopos, variáveis e diferenças entre ambientes.            |
| [Desenvolvimento](desenvolvimento.md)                  | Instalação, banco local, migrations, comandos, testes e cuidados com ferramentas antigas.        |
| [Segurança e dados](seguranca-e-dados.md)              | Autenticação, autorização, identidade, retenção, duplicidade, erros e privacidade.               |
| [Operação](operacao.md)                                | Railway, preparação de release, deploy, backup, rollback, pausa e manutenção.                    |
| [Auditoria da documentação](auditoria-documentacao.md) | Fontes verificadas, limitações e evidências que sustentam a documentação e os badges.            |
| [Galeria segura](screenshots/README.md)                | Oito seções em desktop e celular, com dados inteiramente sintéticos.                             |
| [Exemplo de ambiente](environment.example)             | Nomes e placeholders de desenvolvimento, sem credenciais reais.                                  |

[Resultado da validação de links, capturas e preservação](validacao-documentacao.json).

## Histórico preservado

- [README original do template Shopify](archive/README-template-shopify.md): referência histórica, em inglês. As instruções atuais são as dos guias acima.
- `cart-persistence/`: relatórios de implementação, testes e publicações anteriores. O conteúdo não foi removido nem reescrito nesta auditoria.
- `visual-review/`: evidências locais da repaginação e da publicação, com validações e registros datados.
- `../referencias/`: referências visuais aprovadas, que não especificam dados ou capacidades do produto.

Parte do histórico operacional contém nomes e identificadores reais. Trate-o como documentação interna restrita. Para apresentações, onboarding e material compartilhável, utilize somente [screenshots/](screenshots/README.md), que não reutiliza registros desses arquivos.

## Como manter a documentação

1. Auditar código, `package.json`, lockfile, schemas e configuração da instalação afetada.
2. Atualizar funcionalidades e limites somente depois de implementados e verificados.
3. Registrar a data e o escopo de testes; não promover um relatório histórico a status de CI.
4. Regenerar imagens com as fixtures sintéticas de `tooling/`, sem dumps de clientes.
5. Rever links, exemplos, diagrama e diferenças de runtime em cada mudança estrutural.
6. Preservar evidências anteriores e impedir a distribuição de backups, `.env` e registros pessoais.

O histórico comprova o que foi realizado em uma data; não substitui uma verificação autorizada do estado atual da produção.
