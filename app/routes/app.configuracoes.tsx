import { useLoaderData } from "react-router";
import { loader } from "./app.carrinhos";
import { CartSavingControl } from "../cart/CartSavingControl";
import { Card, PageHeader } from "../ui/OceanUI";
export { loader };

export default function Settings() {
  const { control, report } = useLoaderData<typeof loader>();
  return (
    <main className="oa-page">
      <PageHeader
        title="Configurações"
        icon="settings"
        description="Consulte os parâmetros atuais e controle o salvamento de carrinhos."
      />
      <div className="oa-grid oa-grid-equal">
        <Card>
          <CartSavingControl control={control} action="/app/carrinhos" />
        </Card>
        <Card title="Persistência de carrinhos" icon="cart">
          <dl className="oa-kv">
            <div>
              <dt>Retenção</dt>
              <dd>{report.retentionDays} dias desde a última movimentação</dd>
            </div>
            <div>
              <dt>Inatividade</dt>
              <dd>24 horas sem alteração</dd>
            </div>
            <div>
              <dt>Alerta de armazenamento</dt>
              <dd>300 MB</dd>
            </div>
            <div>
              <dt>Interrupção preventiva</dt>
              <dd>350 MB</dd>
            </div>
          </dl>
          <p className="oa-note">
            Novas inclusões, remoções e alterações de quantidade renovam o prazo
            de retenção. Visualizações e logins não renovam o prazo.
          </p>
        </Card>
      </div>
      <Card title="Regras em vigor" icon="check">
        <ul className="oa-settings-list">
          <li>
            Cada empresa, local B2B e comprador mantém seu próprio registro de
            carrinho.
          </li>
          <li>
            A origem é identificada pelo SKU: prefixo INST para China; demais
            SKUs para Brasil. Produtos sem SKU permanecem com origem não
            identificada.
          </li>
          <li>
            O filtro por origem altera somente a visualização. A geração de
            rascunho utiliza todos os itens do carrinho e exige revisão e
            confirmação.
          </li>
          <li>
            Carrinhos vencidos e suas referências locais de rascunho são
            excluídos após a retenção.
          </li>
        </ul>
      </Card>
    </main>
  );
}
