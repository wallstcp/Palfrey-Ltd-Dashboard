'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Area,
  ReferenceLine,
  ReferenceDot,
} from 'recharts';

function PriceBadgeLabel({ viewBox, value, formatter }) {
  if (!viewBox) return null;
  const { x = 0, y = 0 } = viewBox;
  const label = formatter ? formatter(value) : String(value ?? '—');
  const width = Math.max(64, label.length * 7.2);
  const height = 24;

  return (
    <g transform={`translate(${x + 10},${y - height - 6})`}>
      <rect
        width={width}
        height={height}
        rx={height / 2}
        ry={height / 2}
        fill='rgba(15,23,42,0.9)'
        stroke='rgba(36,203,126,0.55)'
        strokeWidth={1}
      />
      <text
        x={width / 2}
        y={height / 2 + 4}
        fill='#f9fafb'
        fontSize={11}
        fontWeight={600}
        textAnchor='middle'
      >
        {label}
      </text>
    </g>
  );
}

/**
 * SmartLineChart
 * - Accepts time/price as tuples, objects, ISO strings, Date objects, or timestamps.
 * - Optional range chips (1W/1M/3M/1Y/ALL).
 * - Customizable stroke, area fill, height, grid, and formatters.
 *
 * Props:
 *  - data: Array< [time, price] | { ts?:number, date?:string|Date|number, x?:any, time?:any, value?:number, y?:number } >
 *  - height?: number (default 300)
 *  - stroke?: string (default '#22c55e')
 *  - showArea?: boolean (default true)
 *  - showGrid?: boolean (default true)
 *  - ranges?: Array<{k:string, ms:number | 'ALL'}> (default built-in)
 *  - enableRanges?: boolean (default true)
 *  - timeFormatter?: (t:number)=>string (default auto)
 *  - valueFormatter?: (v:number)=>string (default v.toLocaleString())
 *
 * Helpers exported:
 *  - pairToSeries(times:number[]|Array<string|Date|number>, prices:number[]): Normalizes into [{ts, value}]
 *  - mapObjects(arr, timeKey='ts', valueKey='value'): Remap arbitrary object arrays
 */
const DAY = 24 * 60 * 60 * 1000;
const DEFAULT_RANGES = [
  { k: '1W', ms: 7 * DAY },
  { k: '1M', ms: 30 * DAY },
  { k: '3M', ms: 90 * DAY },
  { k: '1Y', ms: 365 * DAY },
  { k: 'ALL', ms: 'ALL' },
];

function toTs(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return v.getTime();
  // ISO string or other -> Date parse
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}
function toNum(v) {
  const n =
    typeof v === 'string' ? Number(v.replace(/[^0-9.+-eE]/g, '')) : Number(v);
  return Number.isFinite(n) ? n : null;
}
function normalizeDatum(d) {
  // tuple [time, price]
  if (Array.isArray(d) && d.length >= 2) {
    const ts = toTs(d[0]);
    const value = toNum(d[1]);
    return ts != null && value != null ? { ts, value } : null;
  }
  // object
  if (d && typeof d === 'object') {
    const tCand = d.ts ?? d.time ?? d.date ?? d.x;
    const vCand = d.value ?? d.y ?? d.price;
    const ts = toTs(tCand);
    const value = toNum(vCand);
    return ts != null && value != null ? { ts, value } : null;
  }
  return null;
}
function normalizeSeries(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map(normalizeDatum)
    .filter(Boolean)
    .sort((a, b) => a.ts - b.ts);
}

/** Pair parallel arrays into normalized series */
export function pairToSeries(times, prices) {
  const out = [];
  const n = Math.min(times?.length || 0, prices?.length || 0);
  for (let i = 0; i < n; i++) {
    const ts = toTs(times[i]);
    const value = toNum(prices[i]);
    if (ts != null && value != null) out.push({ ts, value });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Remap objects with custom keys into normalized series */
export function mapObjects(arr, timeKey = 'ts', valueKey = 'value') {
  if (!Array.isArray(arr)) return [];
  return normalizeSeries(
    arr.map((o) => ({ ts: o?.[timeKey], value: o?.[valueKey] }))
  );
}

export default function SmartLineChart({
  data = [],
  height = 300,
  stroke = '#22c55e',
  showArea = true,
  showGrid = true,
  ranges = DEFAULT_RANGES,
  enableRanges = true,
  activeRange,
  onRangeChange,
  rangeLabel = 'Range:',
  timeFormatter,
  valueFormatter = (v) =>
    Number.isFinite(v) ? v.toLocaleString() : '—',
  status,
  statusTone = 'live',
  annotations = [],
  enableExport = true,
  showCursor = true,
  anchorValue,
  showAnchorLine = true,
  anchorLabel = 'Frame open',
  secondarySeries = [],
  secondaryStroke,
  tooltipAccent,
  showTooltipDelta = true,
}) {
  const accentColor = tooltipAccent ?? stroke;
  const secondaryColor = secondaryStroke ?? 'rgba(148, 163, 184, 0.65)';
  const [internalRange, setInternalRange] = useState(() => activeRange ?? (ranges?.[0]?.k ?? 'ALL'));
  useEffect(() => {
    if (activeRange == null) return;
    setInternalRange(activeRange);
  }, [activeRange]);
  useEffect(() => {
    const keys = (ranges ?? []).map((item) => item.k);
    const current = activeRange ?? internalRange;
    if (!keys.length) return;
    if (current && keys.includes(current)) return;
    const fallback = activeRange ?? keys[0] ?? 'ALL';
    setInternalRange(fallback);
    if (activeRange == null && typeof onRangeChange === 'function') {
      onRangeChange(fallback);
    }
  }, [ranges, activeRange, internalRange, onRangeChange]);
  const selectedRange = activeRange ?? internalRange ?? (ranges?.[0]?.k ?? 'ALL');
  const handleRangeSelect = (key) => {
    if (!key || key === selectedRange) return;
    setInternalRange(key);
    if (typeof onRangeChange === 'function') {
      onRangeChange(key);
    }
  };
  const series = useMemo(() => normalizeSeries(data), [data]);
  const secondary = useMemo(() => normalizeSeries(secondarySeries), [secondarySeries]);

  const cutoff = useMemo(() => {
    const r = ranges.find((rangeItem) => rangeItem.k === selectedRange);
    if (!r || r.ms === 'ALL') return null;
    return Date.now() - r.ms;
  }, [selectedRange, ranges]);

  const view = useMemo(() => {
    if (!cutoff) return series;
    return series.filter((d) => d.ts >= cutoff);
  }, [series, cutoff]);
  const secondaryView = useMemo(() => {
    if (!secondary.length) return secondary;
    if (!cutoff) return secondary;
    return secondary.filter((d) => d.ts >= cutoff);
  }, [secondary, cutoff]);

  const anchor = useMemo(() => {
    if (Number.isFinite(anchorValue)) return Number(anchorValue);
    const firstValue = view[0]?.value;
    return Number.isFinite(firstValue) ? Number(firstValue) : null;
  }, [anchorValue, view]);

  const yDomain = useMemo(() => {
    if (!view.length) return ['auto', 'auto'];
    if (!Number.isFinite(anchor)) return ['auto', 'auto'];
    let min = anchor;
    let max = anchor;
    for (const point of view) {
      if (Number.isFinite(point?.value)) {
        if (point.value < min) min = point.value;
        if (point.value > max) max = point.value;
      }
    }
    const lowerDiff = anchor - min;
    const upperDiff = max - anchor;
    const maxDiff = Math.max(lowerDiff, upperDiff, 0);
    const bufferBase =
      maxDiff === 0
        ? Math.max(Math.abs(anchor) * 0.0005, 1)
        : maxDiff * 0.05;
    const span = Math.max(maxDiff, bufferBase);
    const domainMin = anchor - span;
    const domainMax = anchor + span;
    if (!Number.isFinite(domainMin) || !Number.isFinite(domainMax)) {
      return ['auto', 'auto'];
    }
    return [domainMin, domainMax];
  }, [view, anchor]);

  const lastPoint = useMemo(
    () => (view.length ? view[view.length - 1] : null),
    [view]
  );

  const exportCsv = () => {
    if (!enableExport || !view.length) return;
    const rows = [
      'timestamp,iso,value',
      ...view.map((point) => {
        const iso = new Date(point.ts).toISOString();
        return `${point.ts},${iso},${point.value}`;
      }),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `series-${selectedRange.toLowerCase()}.csv`);
    document.body.appendChild(link);
    link.click();
    link.parentNode?.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const statusLabel =
    status ??
    (selectedRange === 'ALL' ? 'Historic' : 'Live (mock)');

  const formatDiff = (diff) => {
    if (!Number.isFinite(diff)) return '—';
    const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
    const formatted =
      typeof valueFormatter === 'function'
        ? valueFormatter(Math.abs(diff))
        : Math.abs(diff).toLocaleString();
    return `${sign}${formatted}`;
  };

  const tickFmt = (t) => {
    try {
      const d = new Date(t);
      if (timeFormatter) return timeFormatter(t);
      // Simple heuristic: show date if span > ~2 days
      return d.toLocaleString([], {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return String(t);
    }
  };

  const tooltipContent = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const entries = payload.filter(Boolean);
    const primary =
      entries.find((item) => item.stroke === stroke) ?? entries[0];
    const price = Number(primary?.value ?? primary?.payload?.value);
    const diff = Number.isFinite(anchor) && Number.isFinite(price) ? price - anchor : null;
    const pct =
      Number.isFinite(anchor) && anchor !== 0 && Number.isFinite(diff)
        ? (diff / Math.abs(anchor)) * 100
        : null;

    return (
      <div
        style={{
          background: 'rgba(0,0,0,0.9)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: '10px 12px',
          minWidth: 180,
          color: '#f8fafc',
        }}
      >
        <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 6 }}>
          {tickFmt(label)}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span
            style={{
              fontSize: 18,
              fontWeight: 600,
              color: accentColor,
              letterSpacing: '-0.01em',
            }}
          >
            {Number.isFinite(price)
              ? valueFormatter?.(price) ?? price.toLocaleString()
              : '—'}
          </span>
          {showTooltipDelta && Number.isFinite(diff) && (
            <span
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: diff >= 0 ? '#4ade80' : '#f87171',
              }}
            >
              {formatDiff(diff)}
              {Number.isFinite(pct) && (
                <span style={{ opacity: 0.7, marginLeft: 4 }}>
                  ({pct >= 0 ? '+' : ''}
                  {pct.toFixed(2)}%)
                </span>
              )}
            </span>
          )}
        </div>

        {Number.isFinite(anchor) && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              marginTop: 8,
              fontSize: 12,
              opacity: 0.8,
            }}
          >
            <span>Anchor</span>
            <span>{valueFormatter?.(anchor) ?? anchor?.toLocaleString()}</span>
          </div>
        )}

        {entries
          .filter((item) => item !== primary)
          .map((item, idx) => (
            <div
              key={`${item.dataKey ?? 'series'}-${idx}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                marginTop: 6,
                fontSize: 12,
                opacity: 0.85,
              }}
            >
              <span>{item.name ?? item.dataKey}</span>
              <span>
                {Number.isFinite(item.value)
                  ? valueFormatter?.(item.value) ?? item.value.toLocaleString()
                  : '—'}
              </span>
            </div>
          ))}
      </div>
    );
  };

  return (
    <div className='card card-strong lift chart-card' style={{ padding: 16 }}>
      <div className='flex items-center justify-between mb-2 gap-3'>
        <div className='text-sm' style={{ color: 'var(--muted)' }}>
          {enableRanges ? rangeLabel : 'Timeseries'}
        </div>
        {enableRanges && (
          <div className='flex gap-2'>
            {ranges.map((rangeItem) => (
              <button
                key={rangeItem.k}
                onClick={() => handleRangeSelect(rangeItem.k)}
                className={
                  'btn-chip ' +
                  (selectedRange === rangeItem.k ? 'active' : '')
                }
                aria-label={'Set range ' + (rangeItem.label ?? rangeItem.k)}
              >
                {rangeItem.label ?? rangeItem.k}
              </button>
            ))}
          </div>
        )}
        <div className='flex items-center gap-2 ml-auto'>
          <span
            className={`status-pill status-pill--${statusTone}`}
            aria-live='polite'
          >
            {statusLabel}
          </span>
          {enableExport && (
            <button
              type='button'
              className='btn-chip'
              onClick={exportCsv}
              disabled={!view.length}
            >
              Export CSV
            </button>
          )}
        </div>
      </div>

      <div style={{ height, position: 'relative' }}>
        {view.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--muted)',
              fontSize: 12,
            }}
          >
            <div className='chart-skeleton shimmer' aria-hidden='true' />
            <span style={{ position: 'absolute' }}>Loading…</span>
          </div>
        )}
        <ResponsiveContainer width='100%' height='100%'>
          <LineChart
            data={view}
            margin={{ top: 8, right: 16, bottom: 2, left: 0 }}
          >
            <defs>
              <linearGradient id='gSmartLine' x1='0' y1='0' x2='0' y2='1'>
                <stop offset='0%' stopColor={stroke} stopOpacity='0.35' />
                <stop offset='100%' stopColor={stroke} stopOpacity='0.02' />
              </linearGradient>
            </defs>
            {showGrid && (
              <CartesianGrid
                stroke='rgba(255,255,255,0.25)'
                strokeOpacity={0.08}
              />
            )}
            <XAxis
              dataKey='ts'
              tickFormatter={tickFmt}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              minTickGap={24}
            />
            <YAxis
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              domain={yDomain}
            />
            <Tooltip
              content={tooltipContent}
              cursor={
                showCursor
                  ? {
                      stroke: stroke,
                      strokeOpacity: 0.2,
                      strokeWidth: 1,
                    }
                  : false
              }
            />
            {showAnchorLine && Number.isFinite(anchor) && (
              <ReferenceLine
                y={anchor}
                stroke='rgba(56,189,248,0.45)'
                strokeDasharray='4 4'
                strokeWidth={1}
                ifOverflow='extendDomain'
                label={{
                  value: valueFormatter
                    ? `${anchorLabel} · ${valueFormatter(anchor)}`
                    : anchorLabel,
                  position: 'insideTopRight',
                  fill: 'rgba(125,211,252,0.85)',
                  fontSize: 11,
                }}
              />
            )}
            {annotations.map((annotation) => (
              <ReferenceDot
                key={`${annotation.ts}-${annotation.label}`}
                x={annotation.ts}
                y={annotation.value}
                r={4}
                fill={annotation.color ?? stroke}
                stroke='rgba(0,0,0,0.6)'
                isFront
                label={{
                  position: 'top',
                  fill: annotation.color ?? stroke,
                  fontSize: 10,
                  value: annotation.label,
                }}
              />
            ))}
            {showArea && (
              <Area
                type='monotone'
                dataKey='value'
                stroke='none'
                fill='url(#gSmartLine)'
                isAnimationActive={false}
                animationDuration={0}
              />
            )}
            {secondaryView.length > 0 && (
              <Line
                type='monotone'
                dataKey='value'
                data={secondaryView}
                stroke={secondaryColor}
                strokeDasharray='3 3'
                strokeWidth={1.4}
                dot={false}
                isAnimationActive={false}
                animationDuration={0}
                name='Trend'
              />
            )}
            <Line
              type='monotone'
              dataKey='value'
              stroke={stroke}
              strokeOpacity={0.95}
              strokeWidth={2.2}
              dot={false}
              isAnimationActive={false}
              animationDuration={0}
            />
            {lastPoint && (
              <ReferenceDot
                x={lastPoint.ts}
                y={lastPoint.value}
                r={5}
                fill={stroke}
                stroke='#0f172a'
                strokeWidth={2}
                isFront
                label={
                  <PriceBadgeLabel
                    value={lastPoint.value}
                    formatter={valueFormatter}
                  />
                }
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
