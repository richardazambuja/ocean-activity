/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", {"roles": ["region"]}] */
// Named scroll regions are focusable so tables can be scrolled with the keyboard.
import { useState } from "react";
import type { CartLine } from "./domain";
import {
  filterLinesByOrigin,
  originAppearance,
  originForSku,
  type OriginFilter,
} from "./origin";

const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    value / 100,
  );

export function CartItemsTable({ items }: { items: readonly CartLine[] }) {
  const [origin, setOrigin] = useState<OriginFilter>("ALL");
  const visible = filterLinesByOrigin(items, origin);
  return (
    <>
      <div
        className="oa-table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Produtos do carrinho com rolagem horizontal"
      >
        <table
          style={{ width: "100%", borderCollapse: "collapse" }}
          aria-label="Produtos do carrinho"
        >
          <thead>
            <tr>
              {[
                "Produto",
                "SKU / variante",
                "ORIGEM",
                "Quantidade",
                "Unitário",
                "Subtotal",
              ].map((label) => (
                <th
                  key={label}
                  scope="col"
                  style={{
                    textAlign: "left",
                    padding: 12,
                    background: "#f6f6f7",
                  }}
                >
                  {label === "ORIGEM" ? (
                    <label>
                      ORIGEM
                      <select
                        aria-label="Filtrar produtos por origem"
                        value={origin}
                        onChange={(event) =>
                          setOrigin(event.target.value as OriginFilter)
                        }
                        style={{
                          display: "block",
                          marginTop: 6,
                          padding: "6px 8px",
                          border: "1px solid #ccc",
                          borderRadius: 7,
                          background: "#fff",
                          fontSize: 13,
                        }}
                      >
                        <option value="ALL">Todos</option>
                        <option value="BRAZIL">Brasil</option>
                        <option value="CHINA">China</option>
                      </select>
                    </label>
                  ) : (
                    label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((item, index) => {
              const appearance = originAppearance[originForSku(item.sku)];
              return (
                <tr key={index}>
                  <td
                    style={{
                      padding: 12,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    {item.image && (
                      <img
                        src={item.image}
                        alt=""
                        width="56"
                        height="56"
                        style={{ objectFit: "cover", borderRadius: 7 }}
                      />
                    )}
                    <div>
                      <strong>{item.title}</strong>
                      {Object.entries(item.properties).map(([key, value]) => (
                        <div key={key} style={{ fontSize: 12 }}>
                          {key}: {value}
                        </div>
                      ))}
                      {item.sellingPlan && <div>Plano: {item.sellingPlan}</div>}
                    </div>
                  </td>
                  <td>
                    {item.sku?.trim() ? item.sku : "Sem SKU"}
                    <br />
                    <small>
                      {item.variant} · #{item.variantId}
                    </small>
                  </td>
                  <td>
                    <span
                      style={{
                        color: appearance.color,
                        background: appearance.background,
                        display: "inline-block",
                        padding: "5px 9px",
                        borderRadius: 12,
                        fontSize: 13,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {appearance.label}
                    </span>
                  </td>
                  <td>{item.quantity}</td>
                  <td>{money(item.price || 0)}</td>
                  <td>{money((item.price || 0) * item.quantity)}</td>
                </tr>
              );
            })}
            {items.length > 0 && visible.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  style={{ padding: 20, textAlign: "center", color: "#616161" }}
                >
                  Nenhum produto corresponde à origem selecionada.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {items.length === 0 ? (
        <p>Este carrinho não contém itens.</p>
      ) : (
        <p
          role="status"
          aria-live="polite"
          style={{ fontSize: 13, color: "#616161" }}
        >
          Exibindo {visible.length} de {items.length} produtos. O filtro altera
          somente a visualização; os valores do carrinho permanecem integrais.
        </p>
      )}
    </>
  );
}
