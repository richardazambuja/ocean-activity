> Registro histórico do piloto. Escopo definitivo, sem recuperação: [PUBLICACAO-DEFINITIVA.md](PUBLICACAO-DEFINITIVA.md).

Atualização do responsável: homologação manual do salvamento concluída com sucesso, com oito testes informados como aprovados. A recuperação automática permanece desativada por instrução atual. Plano definitivo em `PUBLICACAO-DEFINITIVA.md`, aguardando autorização.

# Implantação controlada — 03/12/2026

Status: backend e app implantados, salvamento habilitado exclusivamente para o cliente autorizado. Testes manuais da loja ainda pendentes; não se trata de homologação funcional concluída.

## Acesso

- [Tema não publicado — abrir em cada navegador de teste](https://oceanjoias.shop/?preview_theme_id=190335844452).
- [Painel CARRINHOS no Admin](https://admin.shopify.com/store/mrdvrf-6a/apps/ocean-activity-ocean-joias-1/app/carrinhos).
- [Editor da cópia de teste](https://admin.shopify.com/store/mrdvrf-6a/themes/190335844452/editor).

Conta autorizada: **richard07190lobo@gmail.com**, cliente Shopify **31367954038884**. O cadastro e o vínculo B2B dessa conta foram somente consultados, sem alterações. O backend verifica o ID assinado pela Shopify; outra conta não recebe acesso ao recurso de carrinhos.

O tema `OCEAN — Carrinhos — Homologação controlada 03-12` permanece UNPUBLISHED. O tema principal continua sendo `189880565860`. A cópia preserva todas as configurações anteriores e acrescenta somente o embed `Carrinhos salvos Ocean`, habilitado para salvamento e com recuperação desligada.

## Backup e possibilidade de restauração

Backup privado: `backups/cart-homologacao-20261203/postgres-before.dump`, 698.381 bytes, SHA-256 `68554b1cdd34cafbdcfe16dca477b9c9bf872dcd66bb0563aeb0b981ce218c09`.

Foi obtido por pg_dump via SSH sobre o serviço privado existente, sem criar acesso público ao PostgreSQL. A restauração integral foi executada com sucesso em PostgreSQL 18 temporário local, posteriormente encerrado e removido. Foram recuperados 1 registro de Session, 10.825 ActivityEvent e 3.073 CustomerIdentityGrant, além da baseline de migrations. A migration aditiva foi aplicada nessa cópia: estrutura e hashes dos registros anteriores permaneceram idênticos e o Prisma não detectou diferença de schema.

Também foi ensaiado localmente o início do backend anterior com as tabelas novas presentes: seu `prisma migrate deploy` conclui sem migration pendente. Assim, o rollback do app pode manter os dados e as tabelas novas. Não restaurar o dump sobre produção como rotina de rollback, pois isso descartaria eventos posteriores ao backup.

A pasta de backup está privada e ignorada pelo Git; inclui ainda o arquivo `backend-before.tar.gz`, com código/build atuais antes da implantação, e os registros de versões. A chave SSH temporária usada na operação foi revogada no Railway e seus arquivos locais foram removidos.

## Versões para auditoria e rollback

| Componente | Anterior | Atual |
|---|---|---|
| Backend Railway | `03136141-6ed0-4968-9253-63114debd109` | `0c10dc67-c8ce-4750-8edd-6fdfb9bcb9bb` |
| Primeiro deploy da migration | — | `47ff425c-1ba5-4598-abcd-f954d544b642` |
| App Shopify | `ocean-activity-ocean-joias-2` | `ocean-cart-pilot-20261203` |
| Versão Shopify GID | `1200713334785` | `1278115086337` |

O deployment de ativação apenas habilitou a flag do piloto, com a mesma base de código. Nenhum serviço, ambiente, instância PostgreSQL ou plano foi criado. O projeto Railway continua com somente `production`, `ocean-activity-app` e `Postgres` existentes.

## Checagens depois da implantação

- Somente `20261202120000_persistent_carts` foi aplicada; a baseline original manteve seu checksum. Os logs confirmam início normal do servidor.
- Arquivos do Pixel, identificação, ingestão, servidor e lockfile foram comparados à cópia do código que estava em execução antes do deploy. Configuração e identidade do Pixel `3064299620` ficaram iguais após a liberação Shopify e após a ativação do backend.
- Os 10.825 eventos e 3.073 grants continuaram presentes. As consultas Admin pelo próprio app continuaram respondendo 200 com os mesmos escopos.
- Cliente autorizado: leitura do recurso responde 200; outra identidade assinada: 403; anônimo: 401; assinatura falsa: 400. Essas chamadas são smoke tests sintéticos somente de leitura; não substituem login nem testes de carrinho no navegador.
- A consulta de preview com cookies renderiza o embed novo no tema correto. O tema publicado não contém o embed novo. A releitura de settings_data confirma que os demais valores da cópia não mudaram.
- Não houve criação de pedido, alteração de estoque, checkout, frete, mínimos, workflow, cadastro B2B ou regra de catálogo. Nenhum carrinho foi preenchido artificialmente para simular resultado de teste.
- A coleta efetiva do Pixel no navegador e as operações reais de carrinho serão verificadas nos testes manuais abaixo.

## Flags e escopos

`OCEAN_CART_ENABLED=true`; `OCEAN_CART_CUSTOMER_ALLOWLIST=31367954038884`; `OCEAN_CART_RESTORE_ENABLED=false`; `OCEAN_CART_ORDER_WEBHOOK_READY=false`.

Os escopos existentes `read_customers`, `read_products`, `write_app_proxy`, `read_customer_events` e `write_pixels` foram preservados. A consulta real ao vínculo B2B foi aceita com `read_customers`, por isso a exigência redundante de `read_companies` foi removida do gate de recuperação. Não foi solicitado nem concedido escopo adicional.

A recuperação automática entre dispositivos continua separada do salvamento. Falta `read_orders` e a homologação do webhook `orders/create` com vínculo/token/versão de carrinho, para impedir recuperar itens já convertidos em pedido. Sua ausência não bloqueia o piloto administrativo. O teste 6 permanece pendente dessa etapa; não se deve apresentá-lo como aprovado ou habilitado.

## Testes manuais agora disponíveis

1. Abrir o link de preview em um navegador dedicado e entrar com a conta autorizada. Adicionar produtos e aguardar “Carrinho salvo”.
2. Em sessão de equipe no Admin, abrir CARRINHOS e conferir cliente, SKU, quantidade e totais.
3. Alterar quantidades e remover uma linha; confirmar atualização do mesmo registro.
4. Fechar o navegador e confirmar que o comercial continua consultando os itens no painel.
5. Fazer logout e login: confirmar preservação do registro. Com recuperação desligada, um carrinho Shopify vazio não apaga o salvo.
6. Recuperação em outro dispositivo: **pendente**, conforme escopos/webhook acima. Abrir o mesmo preview no outro dispositivo quando essa etapa for habilitada.
7. Testar carrinho misto: SKU `INST` aparece como China; demais SKUs comerciais, Brasil. Não finalizar pedido.
8. Conferir se as atividades reais continuam entrando no painel atual do Pixel, antes e depois das alterações de carrinho.

A recuperação não depende da expiração de acesso ao catálogo; nenhuma integração com esse mecanismo foi implementada ou investigada para a implantação.

## Rollback seguro se houver regressão

1. Desligar `OCEAN_CART_ENABLED` e o embed de teste; manter a allowlist restrita. Isso não exige apagar registros.
2. Se a regressão for da extensão, liberar novamente `ocean-activity-ocean-joias-2` no mesmo app oficial.
3. Se for do backend, extrair `backend-before.tar.gz` em uma pasta nova e implantar seu código no mesmo serviço Railway, preservando credenciais e variáveis originais. A compatibilidade do startup antigo com as tabelas novas foi ensaiada localmente.
4. Manter as tabelas aditivas e todos os dados; não executar DROP, reset, rollback destrutivo de migration ou restauração completa do banco por causa de uma regressão de código.
5. Conferir saúde do servidor, identidade/configuração do Pixel e eventos existentes.

Não houve falha que comprometesse o aplicativo atual; rollback não foi necessário. O tema de teste não foi publicado e a funcionalidade não foi liberada para outros clientes.
