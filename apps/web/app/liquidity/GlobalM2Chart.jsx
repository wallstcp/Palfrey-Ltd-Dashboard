'use client';

import { useMemo } from 'react';
import TimeseriesCard from '../components/TimeseriesCard';

function formatAsOf(asOf) {
  if (!asOf) return null;
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const TIMEFRAMES = [
  { value: '3m', label: '3M', days: 90 },
  { value: '6m', label: '6M', days: 182 },
  { value: '1y', label: '1Y', days: 365 },
];

export default function GlobalM2Chart({ series, meta, loading, error }) {
  const chartSeries = useMemo(
    () =>
      Array.isArray(series)
        ? series.map((point) => ({
            ts: point?.ts ?? point?.date ?? point?.x ?? null,
            value: point?.value ?? point?.y ?? null,
          }))
        : [],
    [series],
  );

  if (error && (!chartSeries || chartSeries.length === 0)) {
    return (
      <div className='card-mint'>
        <div className='card-head'>
          <div>
            <h3 className='card-title'>Global M2 — YoY</h3>
            <p className='card-subtitle text-white/60'>Unable to load series</p>
          </div>
        </div>
        <p className='mt-4 text-sm text-rose-300'>{error}</p>
      </div>
    );
  }

  const sourceLabel = meta?.source
    ? meta.stale
      ? `${meta.source} · stale`
      : meta.source
    : 'placeholder';
  const subtitle = loading ? 'Loading series…' : `Source: ${sourceLabel}`;
  const footerLabel = formatAsOf(meta?.asOf);

  return (
    <TimeseriesCard
      title='Global M2 — YoY'
      subtitle={subtitle}
      data={chartSeries}
      timeframes={TIMEFRAMES}
      defaultTimeframe='1y'
      footer={
        footerLabel ? (
          <div className='text-xs text-white/50'>
            Updated {footerLabel}
          </div>
        ) : null
      }
      className='card-mint'
    />
  );
}
