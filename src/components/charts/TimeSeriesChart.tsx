import * as React from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { chartColors } from "@/lib/constants";
import { formatPeso, formatPesoCompact } from "@/lib/money";

export interface SeriesDef {
  /** Property of each data row that holds this series' value. */
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

/** One point on the x axis. `x` is the bucket's key; the other properties are series values (null = no data yet). */
export type SeriesRow = { x: string } & Record<string, number | string | null>;

interface TimeSeriesChartProps {
  data: SeriesRow[];
  series: SeriesDef[];
  /**
   * line     change over time, one or more series
   * bar      one series, few buckets
   * stacked  parts of a whole per bucket (the series add up)
   */
  variant: "line" | "bar" | "stacked";
  /** Labels a bucket: short for the axis, complete for the tooltip. */
  formatX: (x: string, style: "axis" | "full") => string;
  /** Exact values in the tooltip. Defaults to pesos. */
  formatValue?: (value: number) => string;
  /** Compact values on the axis. Defaults to compact pesos. */
  formatAxis?: (value: number) => string;
  /** Label of the summed row in a stacked tooltip. */
  totalLabel?: string;
  height?: number;
  /** Draw the zero line, for measures that can go below zero (profit). */
  zeroLine?: boolean;
}

const tickStyle = { fontSize: 11, fill: chartColors.inkMuted } as const;

function value(row: SeriesRow, key: string): number | null {
  const raw = row[key];
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * A stacked segment: a 2px gap of surface between it and the segment beneath,
 * and a rounded data end only on the segment that tops the stack.
 */
function stackedSegment(series: SeriesDef[], index: number) {
  return function StackedSegment(props: unknown) {
    const { x, y, width, height, payload } = props as {
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      payload?: SeriesRow;
    };
    if (x === undefined || y === undefined || !width || !height || height <= 0 || width <= 0 || !payload) return null;
    const above = series.slice(index + 1).some((s) => (value(payload, s.key) ?? 0) > 0);
    const below = series.slice(0, index).some((s) => (value(payload, s.key) ?? 0) > 0);
    const h = Math.max(height - (below ? 2 : 0), 1);
    const r = above ? 0 : Math.min(4, width / 2, h);
    const right = x + width;
    const bottom = y + h;
    const d = `M${x},${bottom} L${x},${y + r} Q${x},${y} ${x + r},${y} L${right - r},${y} Q${right},${y} ${right},${y + r} L${right},${bottom} Z`;
    return <path d={d} fill={series[index].color} />;
  };
}

function SeriesTooltip({
  row,
  series,
  title,
  formatValue,
  showTotal,
  totalLabel,
}: {
  row: SeriesRow;
  series: SeriesDef[];
  title: string;
  formatValue: (value: number) => string;
  showTotal: boolean;
  totalLabel: string;
}) {
  const total = series.reduce((sum, s) => sum + (value(row, s.key) ?? 0), 0);
  return (
    <div className="min-w-44 rounded-sm border border-line-strong bg-white px-3 py-2.5 text-xs shadow-raised">
      <p className="font-medium text-charcoal">{title}</p>
      <ul className="mt-1.5 space-y-1">
        {series.map((s) => {
          const v = value(row, s.key);
          return (
            <li key={s.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted">
                <span aria-hidden className="inline-block size-2 rounded-[2px]" style={{ background: s.color }} />
                {s.label}
              </span>
              <span className="tnum font-medium text-charcoal">{v === null ? "—" : formatValue(v)}</span>
            </li>
          );
        })}
      </ul>
      {showTotal ? (
        <p className="mt-1.5 flex items-center justify-between gap-4 border-t border-line pt-1.5">
          <span className="text-muted">{totalLabel}</span>
          <span className="tnum font-semibold text-charcoal">{formatValue(total)}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Values over time on one axis. Lines get a crosshair; bars get a hover band; both get an exact tooltip. */
export function TimeSeriesChart({
  data,
  series,
  variant,
  formatX,
  formatValue = formatPeso,
  formatAxis = formatPesoCompact,
  totalLabel = "Total",
  height = 280,
  zeroLine = false,
}: TimeSeriesChartProps) {
  const shapes = React.useMemo(() => series.map((_, i) => stackedSegment(series, i)), [series]);
  const isLine = variant === "line";

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke={chartColors.grid} />
          <XAxis
            dataKey="x"
            tickFormatter={(x) => formatX(String(x), "axis")}
            tick={tickStyle}
            tickLine={false}
            axisLine={{ stroke: chartColors.axis }}
            interval="preserveStartEnd"
            minTickGap={28}
            padding={isLine ? { left: 8, right: 8 } : undefined}
          />
          <YAxis
            tickFormatter={(v) => formatAxis(Number(v))}
            tick={tickStyle}
            tickLine={false}
            axisLine={false}
            width={58}
            tickCount={5}
            domain={[(min: number) => Math.min(0, min), "auto"]}
          />
          <Tooltip
            isAnimationActive={false}
            cursor={isLine ? { stroke: chartColors.axis, strokeWidth: 1 } : { fill: "var(--chart-hover, rgb(40 21 9 / 0.045))" }}
            content={({ active, payload }) => {
              const row = active && payload && payload.length > 0 ? (payload[0].payload as SeriesRow | undefined) : undefined;
              if (!row) return null;
              return (
                <SeriesTooltip
                  row={row}
                  series={series}
                  title={formatX(row.x, "full")}
                  formatValue={formatValue}
                  showTotal={variant === "stacked" && series.length > 1}
                  totalLabel={totalLabel}
                />
              );
            }}
          />
          {zeroLine ? <ReferenceLine y={0} stroke={chartColors.quiet} strokeWidth={1} /> : null}
          {series.map((s, i) =>
            isLine ? (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                type="linear"
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={data.length <= 1 ? { r: 4, fill: s.color, stroke: chartColors.surface, strokeWidth: 2 } : false}
                activeDot={{ r: 4, fill: s.color, stroke: chartColors.surface, strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : variant === "stacked" ? (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="stack"
                fill={s.color}
                maxBarSize={24}
                shape={shapes[i]}
                isAnimationActive={false}
              />
            ) : (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color}
                maxBarSize={24}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
