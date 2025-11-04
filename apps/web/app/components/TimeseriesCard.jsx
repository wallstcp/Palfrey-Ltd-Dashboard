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
} from 'recharts';

const DEFAULT_TIMEFRAMES = [
  { value: '24h', label: '24h', hours: 24 },
  { value: '7d', label: '7d', days: 7 },
  { value: '30d', label: '30d', days: 30 },
];

function parseEpoch(entry, index) {
  if (!entry) return Number.NaN;
  const candidates = [entry.ts, entry.t, entry.date, entry.x];
  for (const candidate of candidates) {
    if (candidate == null) continue;
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
    const num = Number(candidate);
    if (Number.isFinite(num) && num > 8_000_000_000) return num;
    const parsed = Date.parse(candidate);
    if (Number.isFinite(parsed)) return parsed;
  }
  return index;
}

function normalize(data = []) {
  return data
    .map((entry, index) => {
      if (!entry) return null;
      const y =
        entry.value ??
        entry.y ??
        entry.a ??
        entry.close ??
        entry.price ??
        null;
      const epoch = parseEpoch(entry, index);
      if (!Number.isFinite(y)) return null;
      return {
        x: Number.isFinite(epoch) ? epoch : index,
        epoch: Number.isFinite(epoch) ? epoch : null,
        y: Number(y),
        label:
          entry.label ??
          entry.date ??
          entry.ts ??
          entry.t ??
          new Date(Number.isFinite(epoch) ? epoch : Date.now()).toISOString(),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.x - b.x);
}

function filterSeries(series, config) {
  if (!config || !series.length) return series;
  if (typeof config.points === 'number') {
    return series.slice(-Math.max(1, config.points));
  }
  const hours = Number(config.hours);
  const days = Number(config.days);
  const windowMs =
    Number.isFinite(hours) ? hours * 3600_000 : Number.isFinite(days) ? days * 86_400_000 : null;
  if (!Number.isFinite(windowMs) || !windowMs) return series;
  const latest = series.at(-1);
  if (!latest?.epoch) return series;
  const cutoff = latest.epoch - windowMs;
  return series.filter((point) => !point.epoch || point.epoch >= cutoff);
}

function formatDate(value) {
  const date = new Date(Number(value));
  if (Number.isNaN(date.getTime())) return String(value);
  const diffHours = Math.abs(Date.now() - date.getTime()) / 3_600_000;
  if (diffHours <= 36) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function labelFromPayload(payload, fallback) {
  if (!payload?.length) return fallback;
  const raw = payload[0]?.payload?.label;
  if (!raw) return fallback;
  const date = new Date(raw);
  if (!Number.isNaN(date.getTime())) {
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return String(raw);
}

export default function TimeseriesCard({
  title,
  subtitle,
  data = [],
  height = 320,
  footer,
  className = 'card-mint',
  timeframes,
  defaultTimeframe,
  onTimeframeChange,
}) {
  const series = useMemo(() => normalize(data), [data]);
  const options = Array.isArray(timeframes) && timeframes.length > 0 ? timeframes : DEFAULT_TIMEFRAMES;
  const [activeTf, setActiveTf] = useState(
    () => defaultTimeframe ?? options?.[0]?.value ?? null,
  );

  useEffect(() => {
    if (!options.length) return;
    const exists = options.some((opt) => opt.value === activeTf);
    if (!exists) {
      setActiveTf(options[0].value);
    }
  }, [options, activeTf]);

  useEffect(() => {
    if (!options.length || !defaultTimeframe) return;
    if (
      defaultTimeframe !== activeTf &&
      options.some((opt) => opt.value === defaultTimeframe)
    ) {
      setActiveTf(defaultTimeframe);
    }
  }, [defaultTimeframe, options, activeTf]);

  const activeConfig = useMemo(
    () => options.find((opt) => opt.value === activeTf) ?? options[0] ?? null,
    [options, activeTf],
  );

  const filteredSeries = useMemo(() => {
    const candidate = filterSeries(series, activeConfig);
    return candidate.length ? candidate : series;
  }, [series, activeConfig]);

  const hasData = filteredSeries.length > 0;

  const handleSelect = (value) => {
    setActiveTf(value);
    onTimeframeChange?.(value);
  };

  return (
    <div className={className}>
      {(title || subtitle || options.length > 0) && (
        <div className='card-head'>
          <div>
            {title && <div className='text-white text-sm font-semibold'>{title}</div>}
            {subtitle && <div className='text-white/60 text-xs mt-0.5'>{subtitle}</div>}
          </div>
          {options.length > 0 && (
            <div className='tf-switch'>
              {options.map((opt) => (
                <button
                  key={opt.value}
                  type='button'
                  className={`tf-chip${opt.value === activeConfig?.value ? ' tf-chip--active' : ''}`}
                  onClick={() => handleSelect(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ width: '100%', height }}>
        {hasData ? (
          <ResponsiveContainer>
            <LineChart data={filteredSeries} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid stroke='rgba(255,255,255,0.06)' strokeDasharray='3 3' />
              <XAxis
                dataKey='x'
                tickFormatter={formatDate}
                tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 12 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.15)' }}
                tickLine={{ stroke: 'rgba(255,255,255,0.15)' }}
                minTickGap={24}
                type='number'
                domain={['dataMin', 'dataMax']}
              />
              <YAxis
                width={48}
                tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 12 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.15)' }}
                tickLine={{ stroke: 'rgba(255,255,255,0.15)' }}
                tickFormatter={(v) => Number(v).toLocaleString()}
                allowDecimals
                dataKey='y'
              />
              <Tooltip
                contentStyle={{
                  background: 'rgba(0,0,0,0.9)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 12,
                  color: '#fff',
                }}
                labelFormatter={(value, payload) => labelFromPayload(payload, formatDate(value))}
                formatter={(v) => [Number(v).toLocaleString(), title || '']}
              />
              <Line
                type='monotone'
                dataKey='y'
                dot={false}
                stroke='var(--mint-base, #22c55e)'
                strokeWidth={2}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className='h-full flex items-center justify-center text-white/50 text-sm'>
            No data
          </div>
        )}
      </div>

      {footer && <div className='mt-3 text-xs text-white/50'>{footer}</div>}
    </div>
  );
}
