> Registro histórico do piloto. Escopo definitivo, sem recuperação: [PUBLICACAO-DEFINITIVA.md](PUBLICACAO-DEFINITIVA.md).

# Homologação no aplicativo e na loja existentes

Procedimento de 03/12/2026, aprovado para implantação controlada. Resultado atual em `IMPLANTACAO-2026-12-03.md`. Reutilizar Railway, PostgreSQL, app e App Proxy atuais. Não criar serviços, ambientes, bancos remotos, lojas ou planos. Testes locais usam PostgreSQL temporário isolado e somente dados fictícios.

## O que já está preparado

- Migration aditiva: `20261202120000_persistent_carts`. A baseline `00000000000000_ocean_joias_init` foi reaproveitada sem alteração. As tabelas Session, ActivityEvent e CustomerIdentityGrant são preservadas.
- App Proxy: o mesmo `/apps/ocean-activity`, operação `resource=cart`, com assinatura Shopify e lista de clientes autorizados no backend.
- Painel: seção CARRINHOS, consultável pelo comercial mesmo após logout do cliente e com novas gravações desligadas.
- Ativação independente de salvamento e recuperação. Sem autorizador externo nem comprovação de atividade recente.
- Sem polling periódico; eventos agrupados por 200 ms, CAS, idempotência e ausência de gravação quando o conteúdo não mudou.

## Pacote para revisão

```sh
npm run cart:prepare-homologation
```

Cria uma cópia em `/tmp`, com `HOMOLOGACAO.json`, sem modificar a cópia Railway original. Reaproveita runtime Express, scripts de implantação, schema PostgreSQL e migration inicial. Verifica por checksum os arquivos preservados do Pixel/identificação, ingestão, configuração Shopify, servidor, Dockerfile e lockfile. Não executa comandos remotos nem copia credenciais. O `npm test` dessa cópia usa o executor PostgreSQL local; a raiz de desenvolvimento mantém também a suíte SQLite.

## Riscos a revisar antes do deploy

| Risco real | Controle proposto |
|---|---|
| Um tema não publicado não isola backend ou banco | Deploy e migration no app atual só após autorização; flags desligadas e allowlist vazia no primeiro deploy. |
| Reinício do servidor pode interromper brevemente ingestão do Pixel | Usar o processo Railway já existente, janela acompanhada, verificar ingestão antes/depois e manter rollback para a versão atual. Não reinstalar/recriar o Pixel. |
| Migration em banco compartilhado | Backup pelo processo atual; conferir histórico/checksum; executar somente a migration aditiva. Nenhum ALTER/DROP das tabelas existentes. Testar reaplicação/idempotência local. |
| Versão Shopify pode republicar as extensões do app | Conferir diff do pacote antes de liberar: Pixel e identificação existentes byte a byte preservados. Usar o app oficial exato; não trocar IDs, token, endpoint ou configuração do Pixel. |
| Usuários comuns podem alcançar o proxy diretamente | Backend aceita somente os IDs da allowlist, derivados da assinatura Shopify. Lista vazia/ausente nega todos. Checkbox do tema não é uma autorização. |
| Tema não publicado compartilha cookies e carrinho com a loja atual | Usar perfil de navegador separado, contas fictícias e URLs de preview. Não usar contas reais; não efetuar checkout/pedido. |
| Produtos fictícios podem aparecer na loja atual | Definir produtos de teste pelo processo existente antes do piloto; restringir sua publicação ao contexto B2B de teste quando suportado. Isso exige alteração de dados na loja e também aguarda autorização. |
| Última alteração pode não chegar ao backend se a página fechar imediatamente ou houver falha de rede/Admin | Confirmar “Carrinho salvo” antes de logout nos testes. Nova tentativa no próximo evento de carrinho/rede/foco/página. Sem promessa de captura quando o embed não carrega. |
| Conflito entre dispositivos ou recuperação parcial | Versão atômica, revisão explícita e preservação do salvo. Não somar quantidades nem substituir automaticamente pelo resultado parcial. |
| Escopos/vínculo de pedidos incompatíveis com recuperação | Homologar salvamento sozinho; manter recuperação desligada. Ativá-la exige revisão separada, sem condicionar persistência à expiração de catálogo. |
| Retenção de dados no banco atual | 90 dias desde a última alteração; privacidade e purge no processo existente. Não criar workflow ou serviço novo. |

## Sequência depois da autorização

1. Registrar versão atual do backend/app, checksum da baseline e estado de saúde do Pixel. Conferir `_prisma_migrations` em leitura e backup existente. Não executar db push/reset nem recriar as tabelas atuais.
2. Disponibilizar o pacote no serviço Railway existente e aplicar a migration aditiva pelo processo atual, mantendo `OCEAN_CART_ENABLED=false`, `OCEAN_CART_CUSTOMER_ALLOWLIST=` vazio, `OCEAN_CART_RESTORE_ENABLED=false` e `OCEAN_CART_ORDER_WEBHOOK_READY=false`. Manter `DATABASE_URL`, `OCEAN_TARGET_SHOP`, credenciais, variáveis e escopos atuais. Revalidar ingestão do Pixel imediatamente.
3. Disponibilizar a atualização da extensão no mesmo app, preservando o Pixel. Não publicar o tema de teste. O tema ativo deve continuar com o novo embed desligado. Preparar uma cópia não publicada do tema atual com o embed “Carrinho persistente Ocean” habilitado apenas para salvamento.
4. Definir contas fictícias com IDs Shopify conhecidos e acesso B2B pelo cadastro/processo atual. Definir variantes fictícias Brasil/China. Preencher `OCEAN_CART_CUSTOMER_ALLOWLIST=ID1,ID2` e depois ativar `OCEAN_CART_ENABLED=true`. A lista usa IDs exatos, sem curingas, tags ou identidade enviada no corpo.
5. Em navegador isolado, adicionar itens, alterar quantidade, remover e esvaziar. Conferir no painel cliente/empresa/SKU/quantidade e atualização do mesmo registro. Observar a rede: sem chamadas de polling em repouso e sem POST write quando nada mudou.
6. Sair da conta, fechar o navegador e consultar CARRINHOS em sessão Admin independente: conteúdo deve continuar acessível ao comercial. Reabrir com carrinho vazio e recuperação desligada: salvo deve ser preservado. Tentar uma conta fictícia fora da allowlist: o proxy deve negar leitura/gravação do recurso.
7. Testar conflitos com dois navegadores, falha temporária do backend, retorno de rede e atualização do drawer. Confirmar que atividades do Pixel continuam entrando antes, durante e depois. Não criar pedidos, alterar mínimos/frete, estoque ou checkout.
8. Se a Etapa A passar, registrar evidências com dados fictícios. A recuperação é uma Etapa B independente: verificar escopos B2B/pedidos e webhook necessários, obter autorização de qualquer configuração adicional e habilitar somente para as contas de teste. Ao retornar com unidade B2B válida e carrinho vazio, deve recuperar via Ajax. Sem vínculo B2B, deve negar recuperação e manter a consulta comercial. Não testar expiração de catálogo.
9. Havendo incompatibilidade na recuperação, deixá-la desligada e aprovar somente salvamento/visualização. A liberação a clientes reais fica para autorização posterior.

## Reversão

Desligar `OCEAN_CART_RESTORE_ENABLED` mantém salvamento e painel. Desligar `OCEAN_CART_ENABLED` ou esvaziar a allowlist interrompe acesso de clientes ao recurso; o comercial continua consultando carrinhos retidos. Desligar o embed no tema de teste e retornar ao backend anterior se houver regressão. Não apagar tabelas nem dados existentes. Privacidade continua disponível.

O deploy controlado foi autorizado e executado. Backend e tema de teste estão disponíveis exclusivamente para o cliente autorizado; testes manuais e recuperação permanecem nas condições registradas em `IMPLANTACAO-2026-12-03.md`.
