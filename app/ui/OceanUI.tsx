import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useRevalidator } from "react-router";

export const destinations = [
  { to: "/app", label: "Painel", icon: "home" },
  { to: "/app/carrinhos", label: "Carrinhos", icon: "cart" },
  { to: "/app/atividades", label: "Atividades", icon: "activity" },
  { to: "/app/clientes", label: "Clientes monitorados", icon: "users" },
  { to: "/app/rascunhos", label: "Rascunhos", icon: "file" },
  { to: "/app/configuracoes", label: "Configurações", icon: "settings" },
] as const;

export type IconName =
  | (typeof destinations)[number]["icon"]
  | "eye"
  | "box"
  | "clock"
  | "arrow"
  | "refresh"
  | "chart"
  | "pie"
  | "search"
  | "filter"
  | "building"
  | "check"
  | "close"
  | "menu"
  | "money";
const paths: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="m3 10 9-7 9 7v10H3Z" />
      <path d="M9 20v-7h6v7" />
    </>
  ),
  cart: (
    <>
      <path d="M2 3h3l3 13h11l3-9H6" />
      <circle cx="9" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
    </>
  ),
  activity: <path d="M2 12h5l3-8 4 16 3-8h5" />,
  users: (
    <>
      <circle cx="9" cy="7" r="4" />
      <path d="M2 21v-3a7 7 0 0 1 14 0v3ZM17 4a4 4 0 0 1 0 8m2 3a6 6 0 0 1 3 6" />
    </>
  ),
  file: (
    <>
      <path d="M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8M8 16h6" />
    </>
  ),
  settings: (
    <>
      <path d="m9 2-1 3-3 1-2 3 2 3-1 3 3 3h3l2 3 3-1 1-3 3-1 2-3-2-3 1-3-3-3h-3l-2-2Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  box: (
    <>
      <path d="m12 2 10 5v10l-10 5-10-5V7Zm0 10 10-5M12 12 2 7m10 5v10M7 4.5l10 5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  refresh: <path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5" />,
  chart: (
    <>
      <path d="M3 3v18h18M6 15l5-5 4 3 6-8m-5 0h5v5" />
    </>
  ),
  pie: (
    <>
      <path d="M12 3v9h9A9 9 0 1 1 12 3Zm4-1v6h6a7 7 0 0 0-6-6Z" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="m15 15 7 7" />
    </>
  ),
  filter: <path d="M3 3h18l-7 8v9l-4-2v-7Z" />,
  building: (
    <path d="M3 22h18M5 22V7h5V2h9v20M8 10v2m0 3v2m5-11v2m3-2v2m-3 3v2m3-2v2m-3 3v6m3-6v6" />
  ),
  check: <path d="m5 12 4 4L20 5" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  money: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8m4-11v14" />
    </>
  ),
};
export function Icon({ name, size = 21 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function OceanShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", closeWithEscape);
    return () => window.removeEventListener("keydown", closeWithEscape);
  }, [open]);
  return (
    <div className="oa-app oa-sidebar-layout">
      {
        <>
          <div className="oa-mobile-bar">
            <span>
              OCEAN <b>ACTIVITY</b>
            </span>
            <button
              ref={menuButton}
              type="button"
              aria-label={open ? "Fechar menu" : "Abrir menu"}
              aria-expanded={open}
              aria-controls="ocean-navigation"
              onClick={() => setOpen(!open)}
            >
              <Icon name={open ? "close" : "menu"} />
            </button>
          </div>
          <aside
            id="ocean-navigation"
            className={`oa-sidebar ${open ? "is-open" : ""}`}
          >
            <Link
              to="/app"
              className="oa-brand"
              aria-label="Ocean Activity — Painel"
              onClick={() => setOpen(false)}
            >
              <svg
                width="47"
                height="42"
                viewBox="0 0 60 48"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M3 34C18 10 29 39 53 12 44 43 24 25 3 34Zm0 10c17-15 31 9 54-8"
                  stroke="#e4b458"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>
                OCEAN <small>ACTIVITY</small>
              </span>
            </Link>
            <nav aria-label="Menu principal">
              {destinations.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/app"}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `oa-nav-link ${isActive ? "is-active" : ""}`
                  }
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
            <div className="oa-sidebar-footer">
              <span className="oa-brand-rule" />
              <small>Acompanhamento comercial</small>
              <span>Atividades e carrinhos da loja</span>
            </div>
          </aside>
        </>
      }
      <div id="ocean-content" className="oa-content">
        {children}
      </div>
    </div>
  );
}

export function RefreshButton() {
  const revalidator = useRevalidator();
  return (
    <button
      type="button"
      className="oa-button oa-icon-button"
      aria-label="Atualizar dados"
      disabled={revalidator.state === "loading"}
      onClick={() => revalidator.revalidate()}
    >
      <Icon name="refresh" />
      <span className="oa-sr-only">Atualizar dados</span>
    </button>
  );
}
export function PageHeader({
  title,
  description,
  icon,
  actions,
  back,
}: {
  title: string;
  description: ReactNode;
  icon?: IconName;
  actions?: ReactNode;
  back?: { to: string; label: string };
}) {
  return (
    <>
      {back && (
        <Link className="oa-back" to={back.to}>
          ← {back.label}
        </Link>
      )}
      <header className="oa-page-header">
        <div>
          <div className="oa-eyebrow">OCEAN ACTIVITY</div>
          <h1>
            {icon && <Icon name={icon} size={29} />} {title}
          </h1>
          <p>{description}</p>
        </div>
        <div className="oa-header-actions">
          {actions}
          <RefreshButton />
        </div>
      </header>
    </>
  );
}
export type Metric = {
  label: string;
  value: ReactNode;
  icon: IconName;
  tone?: "blue" | "purple" | "green" | "amber";
  note?: string;
};
export function Metrics({ items }: { items: Metric[] }) {
  return (
    <section className="oa-metrics" aria-label="Indicadores">
      {items.map((item) => (
        <article
          className={`oa-metric oa-tone-${item.tone ?? "blue"}`}
          key={item.label}
        >
          <span className="oa-metric-icon">
            <Icon name={item.icon} size={27} />
          </span>
          <div>
            <div className="oa-metric-label">{item.label}</div>
            <strong>{item.value}</strong>
            {item.note && <small>{item.note}</small>}
          </div>
        </article>
      ))}
    </section>
  );
}
export function Card({
  title,
  icon,
  children,
  action,
  className = "",
}: {
  title?: string;
  icon?: IconName;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`oa-card ${className}`}>
      {title && (
        <div className="oa-card-heading">
          <h2>
            {icon && <Icon name={icon} />} {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="oa-empty">{children}</p>;
}

const eventNames: Record<string, string> = {
  page_viewed: "Visita a uma página",
  product_viewed: "Visualização de produto",
  product_added_to_cart: "Adição ao carrinho",
};
export const eventLabel = (event: string) => eventNames[event] ?? event;
export function EventBadge({ event }: { event: string }) {
  return (
    <span
      className={`oa-badge oa-tone-${event === "product_added_to_cart" ? "green" : event === "product_viewed" ? "blue" : "purple"}`}
    >
      <Icon
        name={
          event === "product_added_to_cart"
            ? "cart"
            : event === "product_viewed"
              ? "eye"
              : "activity"
        }
        size={16}
      />
      {eventLabel(event)}
    </span>
  );
}

export const formatMoney = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value / 100,
  );
export const formatDate = (value: Date | string) =>
  new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
