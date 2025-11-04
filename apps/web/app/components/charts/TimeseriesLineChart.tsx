'use client';

import { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export type TimeseriesLineChartProps = {
  data?: Array<Record<string, unknown>>;
  xKey?: string;
  yKey?: string;
  height?: number;
  strokeWidth?: number;
  stroke?: string;
  timeframe?: string;
};

const ACCENT = '#22c55e';

export default function TimeseriesLineChart({
  data = [],
  xKey = 'ts',
  yKey = 'value',
  height = 320,
  strokeWidth = 2,
  stroke = ACCENT,
  timeframe = '24h',
}: TimeseriesLineChartProps) {
  const cooked = useMemo(() => {
    if (!Array.isArray(data)) return [];
    return data
      .map((point) => {
        const record = (point ?? {}) as Record<string, unknown>;
        const xRaw = record[xKey];
        const yRaw = record[yKey];
        const x = Number(xRaw);
        const y = Number(yRaw);
        return { x, y };
      })
      .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  }, [data, xKey, yKey]);

  const { yTicks, yDomain } = useMemo(() => {
    if (!cooked.length) {
      return {
        yTicks: [0, 10_000, 20_000, 30_000],
        yDomain: [0, 30_000] as [number, number],
      };
    }
    const maxVal = cooked.reduce((acc, point) => Math.max(acc, point.y), 0);
    const baseStep = 10_000;
    let roundedMax = Math.max(baseStep, Math.ceil(maxVal / baseStep) * baseStep);
    if (roundedMax <= maxVal) {
      roundedMax += baseStep;
    }
    const ticks: number[] = [];
    for (let tick = 0; tick <= roundedMax; tick += baseStep) {
      ticks.push(tick);
    }
    if (ticks.length < 2) {
      ticks.push(roundedMax + baseStep);
    }
    return {
      yTicks: ticks,
      yDomain: [0, ticks[ticks.length - 1]] as [number, number],
    };
  }, [cooked]);

  const { xTicks, tickFmt, tooltipLabelFmt } = useMemo(() => {
    if (!cooked.length) {
      return {
        xTicks: [],
        tickFmt: () => '',
        tooltipLabelFmt: () => '',
      };
    }
    const frameKey = timeframe ?? '24h';
    const first = cooked[0]?.x ?? 0;
    const last = cooked.at(-1)?.x ?? first;
    const span = Math.max(1, last - first);

    const segments =
      frameKey === '24h' ? 6 :
      frameKey === '7d' ? 7 :
      frameKey === '30d' ? 6 : 6;

    const ticks: number[] = [];
    for (let idx = 0; idx <= segments; idx += 1) {
      const position = first + (span * idx) / segments;
      ticks.push(position);
    }

    const labelFormatter = (() => {
      if (frameKey === '24h') {
        const fmt = new Intl.DateTimeFormat(undefined, {
          hour: '2-digit',
          minute: '2-digit',
        });
        return (value: number | string) => fmt.format(new Date(Number(value)));
      }
      if (frameKey === '7d') {
        const fmt = new Intl.DateTimeFormat(undefined, {
          month: 'short',
          day: 'numeric',
        });
        return (value: number | string) => fmt.format(new Date(Number(value)));
      }
      const fmt = new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
      });
      return (value: number | string) => fmt.format(new Date(Number(value)));
    })();

    const tooltipFmt = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      xTicks: ticks,
      tickFmt: labelFormatter,
      tooltipLabelFmt: (value: number | string) => tooltipFmt.format(new Date(Number(value))),
    };
  }, [cooked, timeframe]);

  const valFmt = (v: number | string) =>
    Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 });

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width='100%' height='100%'>
        <LineChart data={cooked} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
          <defs>
            <linearGradient id='tsAreaFill' x1='0' y1='0' x2='0' y2='1'>
              <stop offset='0%' stopColor={ACCENT} stopOpacity={0.28} />
              <stop offset='100%' stopColor={ACCENT} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke='rgba(255,255,255,0.25)' strokeOpacity={0.08} strokeDasharray='3 3' />
          <XAxis
            dataKey='x'
            type='number'
            domain={['dataMin', 'dataMax']}
            ticks={xTicks}
            tickFormatter={tickFmt}
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
            axisLine={{ stroke: 'var(--border)' }}
            tickLine={false}
          />
          <YAxis
            dataKey='y'
            domain={yDomain}
            ticks={yTicks}
            tickFormatter={valFmt}
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
            axisLine={{ stroke: 'var(--border)' }}
            tickLine={false}
            width={60}
          />
          <Tooltip
            labelFormatter={tooltipLabelFmt}
            formatter={(v: number | string) => [valFmt(v), 'Price']}
            contentStyle={{
              background: 'rgba(0,0,0,0.9)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              color: '#fff',
            }}
            labelStyle={{ color: '#fff', opacity: 0.85 }}
          />
          <Area
            type='monotone'
            dataKey='y'
            stroke='none'
            fill='url(#tsAreaFill)'
            isAnimationActive={false}
            animationDuration={0}
          />
          <Line
            type='monotone'
            dataKey='y'
            stroke={stroke}
            strokeWidth={strokeWidth}
            dot={false}
            isAnimationActive={false}
            animationDuration={0}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
