export { action as ingestActivity } from "../app/routes/api.activity";
export { loader as activityDashboard } from "../app/routes/app._index";
export { loader as customerList } from "../app/routes/app.clientes";
export { loader as customerDetail } from "../app/routes/app.clientes_.$customerId";
export { loader as activityHistory } from "../app/routes/app.atividades";
export { loader as draftList } from "../app/routes/app.rascunhos";
export { loader as settingsPage } from "../app/routes/app.configuracoes";

export { loader as customerProducts } from "../app/routes/app.clientes_.$customerId_.produtos";
