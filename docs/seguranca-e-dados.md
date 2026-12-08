# Segurança, dados e regras operacionais

[Índice](README.md) · [Arquitetura](arquitetura.md) · [Operação](operacao.md)

## Fronteiras de confiança

### Painel administrativo

O SDK Shopify autentica as rotas administrativas com `authenticate.admin`. O backend utiliza a loja da sessão nas consultas; um parâmetro de URL não autoriza acesso a outra loja. O App Bridge e os headers de integração incorporada são preservados pelo aplicativo.

Geração de rascunhos possui uma verificação adicional: o backend confirma a identidade individual do funcionário, troca o session token por token **online** e exige `write_draft_orders` no escopo associado ao usuário. O token offline da instalação não amplia a permissão do vendedor. Uma allowlist administrativa opcional pode restringir o acesso ainda mais.

### Identidade do Pixel

1. O App Proxy assinado identifica loja e comprador autenticado.
2. O backend emite uma credencial aleatória de 256 bits, válida por dois minutos, e persiste somente seu SHA-256 em `CustomerIdentityGrant`.
3. O embed disponibiliza o valor bruto no `sessionStorage`, observa a permissão de analytics e sinaliza sua disponibilidade sem publicar o segredo no evento personalizado.
4. O Pixel aguarda uma credencial válida por até 12 segundos, com uma fila limitada a 50 eventos; isso não é uma fila durável de entrega garantida.
5. A ingestão verifica hash, validade, revogação, loja e coerência do cliente. Sem uma credencial válida, `customerId` informado no corpo não prova identidade.

A emissão tem limite de dez grants por cliente/loja em uma janela de um minuto. O evento técnico `authenticated_proxy_request` não representa login de comprador e é excluído das consultas usuais de atividades.

O grant é uma credencial efêmera de analytics, não um token Admin e não uma autorização para recuperar produtos de carrinhos salvos.

### Carrinho e contexto B2B

O servidor verifica assinatura do Proxy pelo SDK, loja esperada, comprador numérico, parâmetros de identidade não ambíguos e timestamp com tolerância de cinco minutos. Consulta a Shopify para confirmar o vínculo entre comprador, empresa e local selecionados.

Os IDs enviados pelo navegador indicam o contexto pretendido; não constituem autorização por si mesmos. A chave de propriedade é:

```text
shop + companyId + companyLocationId + customerId
```

Compradores da mesma empresa não sobrescrevem carrinhos uns dos outros. O mesmo comprador em locais diferentes mantém registros separados. O fluxo ativo aceita `read` e `write`, e a leitura pública devolve versão, estado, fingerprint e metadados — não os produtos salvos.

## Retenção

| Dados                                           | Política efetivamente implementada                                                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Carrinho                                        | Sete dias desde a última movimentação efetiva de produto/quantidade.                                                          |
| Referência local de rascunho                    | Acompanha a retenção do carrinho; a FK permite excluir as tentativas quando o carrinho é removido.                            |
| Prévias de rascunho em `PREVIEW` / `FAILED`     | Validade da prévia de cinco minutos; a limpeza remove essas tentativas vencidas.                                              |
| Tentativas `CREATING` / `UNKNOWN`               | Preservadas para reconciliação durante a retenção; não autorizar repetição cega de criação.                                   |
| Recibos e estruturas comerciais com `expiresAt` | Limpeza por seu vencimento na rotina comercial.                                                                               |
| Solicitação `CartPrivacyRequest`                | O handler define expiração de 90 dias; não é a retenção do carrinho.                                                          |
| `CustomerIdentityGrant`                         | Credencial válida por dois minutos. A expiração de validade não equivale a exclusão automática da linha.                      |
| `ActivityEvent` e `Session`                     | Não entram no purge comercial de sete dias. Não há política geral de expurgo desses eventos/grants implementada nessa rotina. |

Inclusão, remoção ou quantidade diferente renova `updatedAt`/`expiresAt`. Leituras, logins, visualizações, conteúdo idêntico e mudanças apenas de apresentação não renovam o prazo. Um snapshot vencido não deve ser ressuscitado por uma leitura ou por retorno de navegador sem movimentação real.

O status administrativo de inatividade significa 24 horas sem alteração; não exclui imediatamente o carrinho. As consultas usuais desconsideram vencidos, e a manutenção em produção executa limpeza no início do processo e, depois, a cada hora.

Excluir uma referência local não exclui o pedido de rascunho nativo da Shopify. A retenção comercial não autoriza apagar todo o banco, histórico do Pixel ou pedidos nativos.

## Prevenção de duplicidade e concorrência

| Fluxo                     | Mecanismo                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Eventos                   | `eventId` único e `upsert` com atualização vazia: repetir o mesmo evento não cria uma segunda linha.                       |
| Itens de carrinho         | Normalização determinística, agregação de linhas equivalentes e hash do conteúdo.                                          |
| Escrita comercial         | `mutationId` e hash de requisição; reutilização com conteúdo diferente é conflito.                                         |
| Versão do carrinho        | Compare-and-swap por `baseVersion`, transação e atualização condicional.                                                   |
| Controle de salvamento    | Lock da linha de controle em PostgreSQL serializa a pausa e as operações protegidas.                                       |
| Rascunho                  | Chave única por loja, carrinho, geração e versão; prévia vinculada ao ator, fingerprint e validade.                        |
| Resultado externo incerto | Estados `CREATING`/`UNKNOWN`, correlação e reconciliação; a criação não recebe retry automático após uma resposta ambígua. |

Sucesso já registrado devolve a mesma referência. Alterações posteriores são sinalizadas e não atualizam silenciosamente o rascunho anterior. A nova versão exige nova validação antes de uma eventual nova criação.

## Rascunhos e revisão comercial

O backend relê o carrinho persistido; não aceita o filtro visual ou uma lista arbitrária de produtos do formulário como conteúdo autorizado. A prévia inclui os itens completos e verifica a empresa, o local, o contato, endereços e dados nativos das variantes.

- De 1 a 499 linhas para o rascunho; a persistência aceita até 500, mas o fluxo de rascunho não trunca uma linha excedente.
- Planos de assinatura não são descartados silenciosamente; o fluxo bloqueia a situação não suportada.
- Divergência de preço ou mudança relevante entre prévia e confirmação exige nova revisão.
- Política de estoque, disponibilidade e pendências são tratadas conforme a resposta nativa.
- O usuário precisa confirmar explicitamente a revisão; o filtro Brasil/China não remove itens do pedido.
- A entrada nativa não solicita reserva de estoque, desconto automático, envio de cobrança ou conclusão de venda. Frete, mínimo e finalização permanecem sujeitos à revisão na Shopify.

A lista administrativa usa referências locais `SUCCESS`, não uma sincronização contínua do status externo. Não infere cancelamento, pagamento ou conversão em pedido.

## Armazenamento e interrupção preventiva

[`control.server.ts`](../app/cart/control.server.ts) mede, em PostgreSQL, a soma do tamanho dos bancos e do WAL, com reserva de **64 MiB**. Não é uma medição isolada da tabela de carrinhos nem um percentual da franquia do plano Railway.

- Alerta: **300.000.000 bytes (300 MB decimais)**.
- Interrupção preventiva: **350.000.000 bytes (350 MB decimais)**, incluindo o crescimento projetado da operação protegida.
- As verificações ocorrem em operações de escrita e no monitor periódico de um minuto.
- Falha na medição bloqueia a operação comercial protegida; não autoriza gravar sem conferência.
- O bloqueio persiste em `CartControl`; uma retomada administrativa exige nova medição abaixo do limite.

O limite não é um teto geral de armazenamento: Pixel, identidade e outras estruturas podem continuar crescendo. As operações de rascunho também verificam espaço; a pausa administrativa de carrinhos e a flag de rascunhos continuam sendo controles separados.

## Tratamento de erros

| Código / situação | Comportamento relevante                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `400`             | Campos, operação, assinatura ou parâmetros inválidos, conforme o endpoint/SDK.                            |
| `401` / `403`     | Identidade ausente/expirada, loja/origem não permitida ou vínculo/permissão insuficiente.                 |
| `404`             | Carrinho não encontrado/retido ou histórico verificado inexistente.                                       |
| `405` / `415`     | Método ou tipo de conteúdo incompatível com o endpoint.                                                   |
| `409`             | Versão divergente, operação concorrente, confirmação desatualizada ou retomada incompatível com o limite. |
| `413`             | Corpo excedente: ingestão limita o texto a 4.096 caracteres; carrinhos usam leitura limitada a 512 KiB.   |
| `422`             | Dados comerciais ou limites do rascunho não atendidos.                                                    |
| `429`             | Limite de emissão de identidade atingido.                                                                 |
| `500` / `503`     | Falha de armazenamento/serviço ou funcionalidade desativada, conforme o fluxo.                            |

O SDK pode responder com redirecionamento ou status próprio, incluindo `410` na ausência do contexto administrativo esperado. Não interpretar um teste anônimo fora do Admin como acesso autenticado ao painel.

As respostas comerciais usam `Cache-Control: no-store, private`; o isolamento é aplicado no backend, não apenas no filtro da tabela. CORS restringe origens do navegador, mas não substitui a validação de identidade.

## Privacidade e manutenção segura

Sessões, tokens, grants brutos, endereços de prévias, nomes e identificadores reais não devem entrar em screenshots, fixtures públicas ou logs de diagnóstico compartilhados. O caminho da página armazenado no evento também pode ser dado sensível, conforme a URL.

Existem handlers autenticados de solicitação de dados e redação comercial, além da rota administrativa de exportação/entrega. As inscrições de privacidade não estão comprovadas pela configuração oficial auditada; o arquivo de tópicos propostos não constitui ativação. Esses handlers não representam, por si só, uma política completa de exclusão de todos os dados do Pixel e da loja.

Os relatórios e backups anteriores podem conter dados reais. Não exportar `backups/`, arquivos `.env`, sessões ou evidências históricas brutas como parte de um pacote compartilhável. A [galeria nova](screenshots/README.md) usa dados sintéticos desde a origem.
