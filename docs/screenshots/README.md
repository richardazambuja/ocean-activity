# Galeria segura da implementação

[README principal](../../README.md#interfaces) · [Índice técnico](../README.md)

As imagens deste diretório foram capturadas dos componentes atuais de `app/`, usando um bundle local exclusivo de documentação. Os loaders desse bundle fornecem **dados 100% sintéticos**, criados em [`interface-fixture.jsx`](../tooling/interface-fixture.jsx). Não houve anonimização parcial de um dump: nenhum registro de cliente foi utilizado como origem.

O banner de demonstração permanece visível nas capturas. Valores, nomes, produtos, IDs, estados de salvamento e permissões ilustrados são exemplos, não medições nem evidência de configuração da produção. A renderização das telas não substitui testes de autenticação e das ações do backend.

## Interfaces por seção

| Seção                | Desktop                              | Celular                                     |
| -------------------- | ------------------------------------ | ------------------------------------------- |
| Painel geral         | [Abrir](01-painel.png)               | [Abrir](01-painel-mobile.png)               |
| Carrinhos            | [Abrir](02-carrinhos.png)            | [Abrir](02-carrinhos-mobile.png)            |
| Detalhes do carrinho | [Abrir](03-detalhes-carrinho.png)    | [Abrir](03-detalhes-carrinho-mobile.png)    |
| Atividades           | [Abrir](04-atividades.png)           | [Abrir](04-atividades-mobile.png)           |
| Detalhes do cliente  | [Abrir](05-detalhes-cliente.png)     | [Abrir](05-detalhes-cliente-mobile.png)     |
| Clientes monitorados | [Abrir](06-clientes-monitorados.png) | [Abrir](06-clientes-monitorados-mobile.png) |
| Rascunhos            | [Abrir](07-rascunhos.png)            | [Abrir](07-rascunhos-mobile.png)            |
| Configurações        | [Abrir](08-configuracoes.png)        | [Abrir](08-configuracoes-mobile.png)        |

Desktop: viewport de 1586 × 1000; celular: 390 × 844. As capturas são de página inteira, portanto a altura do arquivo pode ser maior que a do viewport. O [manifesto](manifest.json) registra data, origem dos dados, dimensões de captura e SHA-256 dos PNGs.

<a id="reproduzir-as-capturas"></a>

## Reproduzir as capturas

Utilize uma instalação existente do Playwright e um Chromium já disponível no host. O gerador não instala pacotes e não adiciona dependências ao aplicativo. `esbuild` e TypeScript são os já disponíveis no projeto.

Na raiz, ajuste os caminhos do seu ambiente:

```bash
export OCEAN_DOCS_PLAYWRIGHT="/caminho/para/playwright/index.mjs"
# Definir somente se a instalação usa um diretório próprio de navegadores:
export PLAYWRIGHT_BROWSERS_PATH="/caminho/para/navegadores-existentes"

node docs/tooling/capture-screenshots.mjs
```

O comando inicia um servidor apenas em `127.0.0.1`, empacota as views reais sem módulos de servidor e captura as oito seções nos dois tamanhos. Ações são bloqueadas, requisições externas são recusadas e nenhum banco é aberto. Ao concluir, o servidor e o navegador são encerrados.

O gerador valida os títulos, o menu de seis destinos, o banner de dados sintéticos, a ausência de overflow global em celular, erros de JavaScript e requisições externas/de mutação. Ele não afirma uma auditoria completa de acessibilidade ou de segurança da aplicação.

## Política de publicação de imagens

- Regenerar a partir das fixtures, em vez de capturar o Admin com clientes reais.
- Não inserir tokens, e-mails, endereços, telefones ou identificadores reais nas fixtures.
- Não utilizar `referencias/` como screenshots da implementação.
- Não reutilizar as evidências antigas de `../visual-review/` ou `../cart-persistence/` para material compartilhável sem revisão de dados pessoais.
- Atualizar o manifesto junto com as imagens e manter o aviso de demonstração.
