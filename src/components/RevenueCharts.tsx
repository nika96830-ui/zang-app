import type { MonthlyRevenueMetric } from "../services/billing";

function formatMoney(value: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${Math.round(value).toLocaleString()} ${currency.toUpperCase()}`;
  }
}

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function MrrTrendChart({
  data,
  currency,
}: {
  data: MonthlyRevenueMetric[];
  currency: string;
}) {
  const width = 720;
  const height = 260;
  const left = 50;
  const right = 12;
  const top = 20;
  const bottom = 40;
  const max = Math.max(1, ...data.map((item) => item.mrr));
  const points = data.map((item, index) => {
    const x = left + (index / Math.max(1, data.length - 1)) * (width - left - right);
    const y = height - bottom - (item.mrr / max) * (height - top - bottom);
    return { x, y, item };
  });
  const line = points.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
  const baseline = height - bottom;

  return (
    <div className="revenue-chart-wrap">
      <svg className="revenue-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly recurring revenue trend">
        {[0, 0.5, 1].map((fraction) => {
          const y = height - bottom - fraction * (height - top - bottom);
          return (
            <g key={fraction}>
              <line x1={left} y1={y} x2={width - right} y2={y} className="chart-grid-line" />
              <text x={left - 8} y={y + 4} textAnchor="end" className="chart-axis-label">
                {formatMoney(max * fraction, currency)}
              </text>
            </g>
          );
        })}
        <path d={`${line} L ${points.at(-1)?.x ?? left} ${baseline} L ${points[0]?.x ?? left} ${baseline} Z`} className="chart-area" />
        <path d={line} className="chart-line" />
        {points.map((point, index) => (
          <g key={point.item.month}>
            <circle cx={point.x} cy={point.y} r={3.5} className="chart-point" />
            {(index % 2 === 0 || index === points.length - 1) && (
              <text x={point.x} y={height - 12} textAnchor="middle" className="chart-axis-label">
                {monthLabel(point.item.month)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function RevenueMovementChart({ data }: { data: MonthlyRevenueMetric[] }) {
  const width = 720;
  const height = 250;
  const left = 26;
  const right = 12;
  const top = 16;
  const baseline = 118;
  const bottom = 38;
  const max = Math.max(1, ...data.flatMap((item) => [item.newMrr, item.churnedMrr]));
  const groupWidth = (width - left - right) / Math.max(1, data.length);
  const barWidth = Math.min(15, groupWidth * 0.3);

  return (
    <div className="revenue-chart-wrap">
      <svg className="revenue-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="New and churned recurring revenue by month">
        <line x1={left} y1={baseline} x2={width - right} y2={baseline} className="chart-grid-line" />
        {data.map((item, index) => {
          const center = left + index * groupWidth + groupWidth / 2;
          const positiveHeight = (item.newMrr / max) * 84;
          const negativeHeight = (item.churnedMrr / max) * 84;
          return (
            <g key={item.month}>
              <rect x={center - barWidth - 1} y={baseline - positiveHeight} width={barWidth} height={positiveHeight} rx="3" className="chart-bar-new" />
              <rect x={center + 1} y={baseline} width={barWidth} height={negativeHeight} rx="3" className="chart-bar-churn" />
              {(index % 2 === 0 || index === data.length - 1) && (
                <text x={center} y={height - 12} textAnchor="middle" className="chart-axis-label">
                  {monthLabel(item.month)}
                </text>
              )}
            </g>
          );
        })}
        <text x={left} y={top + 6} className="chart-axis-label">New</text>
        <text x={left} y={height - bottom} className="chart-axis-label">Churned</text>
      </svg>
    </div>
  );
}

export function formatRevenue(value: number, currency: string) {
  return formatMoney(value, currency);
}
