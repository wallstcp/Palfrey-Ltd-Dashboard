'use client';
import { useMemo, useState } from 'react';
import SmartLineChart from './SmartLineChart';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const FRAME_CONFIG = [
  {
    key: '24H',
    label: 'Last 24 hours',
    hours: 24,
    stepMinutes: 0.5,
    base: 67450,
    trend: -820,
    swing: 920,
    markers: [
      { offsetHours: 6, label: 'EU session open', color: '#38bdf8' },
      { offsetHours: 13.5, label: 'NY cash open', color: '#facc15' },
    ],
  },
  {
    key: '7D',
    label: 'Last 7 days',
    hours: 7 * 24,
    stepMinutes: 5,
    base: 68800,
    trend: -1650,
    swing: 780,
    markers: [{ offsetHours: 72, label: 'FOMC remarks', color: '#f97316' }],
  },
  {
    key: '30D',
    label: 'Last 30 days',
    hours: 30 * 24,
    stepMinutes: 30,
    base: 64250,
    trend: 3150,
    swing: 2150,
    markers: [{ offsetHours: 24 * 14, label: 'CPI release', color: '#f97316' }],
  },
  {
    key: '90D',
    label: 'Last 90 days',
    hours: 90 * 24,
    stepMinutes: 120,
    base: 60200,
    trend: 7200,
    swing: 4200,
    markers: [{ offsetHours: 24 * 52, label: 'ETF inflows', color: '#22c55e' }],
  },
  {
    key: '1Y',
    label: 'Last 1 year',
    hours: 365 * 24,
    stepMinutes: 3 * 60,
    base: 41800,
    trend: 24800,
    swing: 8800,
    markers: [{ offsetHours: 24 * 220, label: 'Halving event', color: '#22c55e' }],
  },
];

const CHART_RANGES = [
  { k: '24H', ms: DAY },
  { k: '7D', ms: 7 * DAY },
  { k: '30D', ms: 30 * DAY },
  { k: '90D', ms: 90 * DAY },
  { k: '1Y', ms: 365 * DAY },
  { k: 'ALL', ms: 'ALL' },
];

function formatUsd(value, opts = {}) {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '—';
  const { minimumFractionDigits = 2, maximumFractionDigits = 2 } = opts;
  return `$${numeric.toLocaleString('en-US', {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
}

function buildBtcSeries(anchorTs, { hours, stepMinutes, base, trend, swing }) {
  const stepMinutesSafe = Math.max(stepMinutes, 1);
  const stepMs = stepMinutesSafe * MINUTE;
  const totalMinutes = Math.max(hours, 1) * 60;
  const steps = Math.max(Math.floor(totalMinutes / stepMinutesSafe), 1);
  const points = steps + 1;
  const series = [];
  const denom = points > 1 ? points - 1 : 1;

  let previous = base;
  for (let idx = 0; idx < points; idx++) {
    const progress = idx / denom;
    const ts = anchorTs - (points - 1 - idx) * stepMs;
    const wavePrimary = Math.sin(idx / Math.max(4, points / 28)) * swing;
    const waveSecondary = Math.cos(idx / Math.max(3, points / 18)) * swing * 0.35;
    const micro = Math.sin(idx * 1.9) * swing * 0.05;
    const drift = trend * progress;
    const rawPrice = base + drift + wavePrimary + waveSecondary + micro;
    const easedPrice = previous + (rawPrice - previous) * 0.7;
    previous = easedPrice;
    series.push([ts, Number(easedPrice.toFixed(2))]);
  }

  return series;
}

export default function SmartLinePlayground() {
  const [frameKey, setFrameKey] = useState('24H');
  const datasets = useMemo(() => {
    const anchor = Math.floor(Date.now() / (5 * MINUTE)) * (5 * MINUTE);
    return FRAME_CONFIG.reduce((acc, config) => {
      acc[config.key] = buildBtcSeries(anchor, config);
      return acc;
    }, {});
  }, []);

  const activeSeries = datasets[frameKey] ?? [];
  const first = activeSeries[0]?.[1];
  const last = activeSeries[activeSeries.length - 1]?.[1];
  const delta = Number.isFinite(first) && Number.isFinite(last) ? last - first : null;
  const deltaPct = Number.isFinite(first) && Number.isFinite(delta) ? (delta / first) * 100 : null;
  const deltaColor = delta != null && delta < 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)';
  const deltaPctColor = deltaPct != null && deltaPct < 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)';
  const absDelta = delta != null ? Math.abs(delta) : null;
  const deltaDigits =
    absDelta == null
      ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
      : absDelta >= 1000
      ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
      : absDelta >= 100
      ? { minimumFractionDigits: 0, maximumFractionDigits: 1 }
      : absDelta >= 1
      ? { minimumFractionDigits: 0, maximumFractionDigits: 2 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 4 };

  const frameConfig = FRAME_CONFIG.find((f) => f.key === frameKey);

  const annotations = useMemo(() => {
    if (!frameConfig || !activeSeries.length) return [];
    const openPoint = activeSeries[0];
    const closePoint = activeSeries[activeSeries.length - 1];
    const out = [
      { ts: openPoint[0], value: openPoint[1], label: 'Open', color: '#38bdf8' },
      { ts: closePoint[0], value: closePoint[1], label: 'Last', color: '#f97316' },
    ];
    const baseTs = openPoint[0];
    (frameConfig.markers ?? []).forEach((marker) => {
      const markerTs = baseTs + marker.offsetHours * HOUR;
      const nearest = activeSeries.reduce((prev, curr) =>
        Math.abs(curr[0] - markerTs) < Math.abs(prev[0] - markerTs) ? curr : prev
      );
      out.push({
        ts: nearest[0],
        value: nearest[1],
        label: marker.label,
        color: marker.color,
      });
    });
    return out;
  }, [activeSeries, frameConfig]);

  return (
    <div className='grid gap-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-sm' style={{ color: 'var(--muted)' }}>
          Time horizon:
        </span>
        {FRAME_CONFIG.map((frame) => (
          <button
            key={frame.key}
            className={'btn-chip ' + (frameKey === frame.key ? 'active' : '')}
            onClick={() => setFrameKey(frame.key)}
          >
            {frame.key}
          </button>
        ))}
      </div>

      <div className='flex flex-wrap items-center gap-4 text-xs' style={{ color: 'var(--muted)' }}>
        <span>{frameConfig?.label ?? 'Custom window'}</span>
        <span>
          Start: <strong style={{ color: 'var(--text, #fff)' }}>{formatUsd(first)}</strong>
        </span>
        <span>
          Last: <strong style={{ color: 'var(--text, #fff)' }}>{formatUsd(last)}</strong>
        </span>
        <span>
          Δ:{' '}
          <strong style={{ color: deltaColor }}>
            {Number.isFinite(delta)
              ? `${delta >= 0 ? '+' : '-'}${formatUsd(Math.abs(delta), deltaDigits)}`
              : '—'}
          </strong>
        </span>
        <span>
          Δ%:{' '}
          <strong style={{ color: deltaPctColor }}>
            {Number.isFinite(deltaPct) ? `${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(2)}%` : '—'}
          </strong>
        </span>
        <span>Points: {activeSeries.length}</span>
      </div>

      <SmartLineChart
        data={activeSeries}
        height={320}
        stroke='#22c55e'
        showArea={true}
        showGrid={true}
        ranges={CHART_RANGES}
        status='Mock feed'
        statusTone='mock'
        annotations={annotations}
        valueFormatter={(v) => formatUsd(v, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
      />
    </div>
  );
}
