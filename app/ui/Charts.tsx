import { useId } from "react";
import { Empty } from "./OceanUI";

// Charts only aggregate records supplied by the authenticated route loader.
export function DailyChart({
  points,
  label,
}: {
  points: { label: string; value: number }[];
  label: string;
}) {
  const gradient = useId().replace(/:/g, "");
  if (!points.length)
    return <Empty>Sem registros para exibir neste recorte.</Empty>;
  const max = Math.max(...points.map((p) => p.value), 1);
  const ceil = Math.max(4, Math.ceil(max / 4) * 4);
  const x = (i: number) =>
    points.length === 1 ? 340 : 48 + i * (584 / (points.length - 1));
  const y = (v: number) => 176 - (v / ceil) * 148;
  const line = points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ");
  return (
    <figure className="oa-chart">
      <svg
        viewBox="0 0 660 214"
        role="img"
        aria-label={`${label}: ${points.map((p) => `${p.label}: ${p.value}`).join("; ")}`}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0b63f6" stopOpacity=".25" />
            <stop offset="100%" stopColor="#0b63f6" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line
              x1="48"
              x2="632"
              y1={y((ceil * i) / 4)}
              y2={y((ceil * i) / 4)}
              stroke="#e8edf4"
            />
            <text x="35" y={y((ceil * i) / 4) + 4} textAnchor="end">
              {(ceil * i) / 4}
            </text>
          </g>
        ))}
        <polygon
          points={`${x(0)},176 ${line} ${x(points.length - 1)},176`}
          fill={`url(#${gradient})`}
        />
        <polyline
          points={line}
          fill="none"
          stroke="#0861f7"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {points.map((p, i) => (
          <g key={p.label}>
            <circle
              cx={x(i)}
              cy={y(p.value)}
              r="4"
              fill="white"
              stroke="#0861f7"
              strokeWidth="2"
            >
              <title>
                {p.label}: {p.value}
              </title>
            </circle>
            {(points.length <= 8 ||
              i % Math.ceil(points.length / 7) === 0 ||
              i === points.length - 1) && (
              <text x={x(i)} y="202" textAnchor="middle">
                {p.label.replace(/\/\d{4}$/, "")}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export function Distribution({
  slices,
  totalLabel,
  caption,
}: {
  slices: { label: string; value: number; display?: string; color: string }[];
  totalLabel: string;
  caption: string;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (!total) return <Empty>Sem valores para distribuir neste recorte.</Empty>;
  let offset = 0;
  return (
    <div className="oa-distribution">
      <svg
        viewBox="0 0 180 180"
        role="img"
        aria-label={`${caption}: ${slices.map((s) => `${s.label} ${s.display ?? s.value}`).join("; ")}`}
      >
        <circle
          cx="90"
          cy="90"
          r="65"
          fill="none"
          stroke="#edf1f6"
          strokeWidth="23"
        />
        {slices
          .filter((s) => s.value > 0)
          .map((slice) => {
            const length = (slice.value / total) * 100;
            const start = offset;
            offset += length;
            return (
              <circle
                key={slice.label}
                cx="90"
                cy="90"
                r="65"
                pathLength="100"
                fill="none"
                stroke={slice.color}
                strokeWidth="23"
                strokeDasharray={`${length} ${100 - length}`}
                strokeDashoffset={-start}
                transform="rotate(-90 90 90)"
              />
            );
          })}
        <text className="oa-donut-total" x="90" y="87" textAnchor="middle">
          {totalLabel}
        </text>
        <text x="90" y="107" textAnchor="middle">
          {caption}
        </text>
      </svg>
      <ul className="oa-legend">
        {slices.map((slice) => (
          <li key={slice.label}>
            <i style={{ background: slice.color }} />
            <span>
              {slice.label}
              <small>{slice.display ?? slice.value}</small>
            </span>
            <b>
              {((slice.value / total) * 100).toLocaleString("pt-BR", {
                maximumFractionDigits: 1,
              })}
              %
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}
