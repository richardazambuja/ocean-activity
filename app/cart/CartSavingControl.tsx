import { Form } from "react-router";
import { Icon } from "../ui/OceanUI";

export type SavingControl = {
  enabled: boolean;
  environmentEnabled: boolean;
  audience: string;
  storageBytes?: string | null;
  storageAlert?: boolean;
  storageBlocked?: boolean;
};
export function SavingStatus({ enabled }: { enabled: boolean }) {
  return (
    <span className={`oa-badge oa-tone-${enabled ? "green" : "amber"}`}>
      <span className="oa-dot" />
      Salvamento {enabled ? "ativado" : "desativado"}
    </span>
  );
}
export function CartSavingControl({
  control,
  action,
}: {
  control: SavingControl;
  action?: string;
}) {
  return (
    <section className="oa-cart-control" aria-label="Controle do salvamento">
      <div className="oa-control-heading">
        <div>
          <Icon name="settings" />
          <h2>Controle do salvamento</h2>
        </div>
        <SavingStatus enabled={control.enabled} />
      </div>
      <p>Público: {control.audience}.</p>
      {control.storageBytes && (
        <p
          role="status"
          className={
            control.storageAlert ? "oa-notice oa-notice-warning" : "oa-notice"
          }
        >
          Uso preventivo estimado:{" "}
          {(Number(control.storageBytes) / 1_000_000).toFixed(1)} MB. Alerta:
          300 MB; interrupção: 350 MB.
          {control.storageBlocked
            ? " Novos salvamentos interrompidos pelo limite de armazenamento."
            : ""}
        </p>
      )}
      <Form method="post" action={action}>
        <button
          type="submit"
          name="intent"
          value={control.enabled ? "pause" : "resume"}
          disabled={!control.enabled && !control.environmentEnabled}
        >
          {control.enabled
            ? "Desativar novos salvamentos"
            : "Retomar salvamento"}
        </button>
      </Form>
      <p className="oa-muted">
        A desativação bloqueia novas requisições de clientes sem reiniciar o
        aplicativo. Os carrinhos salvos continuam disponíveis para a equipe
        comercial durante a retenção.
      </p>
    </section>
  );
}
