'use client';

import { useEffect, useMemo, useState } from 'react';
import { fmtUsd } from '../lib/btc_vs_m2';
import { useFeedStatusEntry } from '../components/FeedStatusContext';

function formatPercent(value) {
  if (!Number.isFinite(value)) return '--';
  const prefix = value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const decimals =
    abs >= 1 ? 2 :
    abs >= 0.1 ? 3 :
    abs >= 0.01 ? 4 :
    abs >= 0.001 ? 5 : 6;
  return `${prefix}${abs.toFixed(decimals)}%`;
}

function formatTick(diff) {
  if (!Number.isFinite(diff)) return '--';
  const prefix = diff > 0 ? '+' : diff < 0 ? '-' : '';
  const abs = Math.abs(diff);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}$${formatted}`;
}

function formatLabel(dateLike) {
  if (!dateLike) return 'standby';
  const date = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(date.getTime())) return 'standby';
  return `@ ${date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`;
}

export default function AssetStaticKpi({
  symbol,
  descriptor = 'Live Spot',
  price,
  pctChange,
  tickChange,
  source = 'synthetic feed',
  updatedAt,
  feedId,
  timeframes,
  defaultTimeframe,
  onTimeframeChange,
}) {
  const statusId = feedId ?? `${String(symbol || 'asset').toLowerCase()}-live`;
  const { markLive } = useFeedStatusEntry(statusId);
  const hasTf = Array.isArray(timeframes) && timeframes.length > 0;
  const [activeTf, setActiveTf] = useState(
    () => defaultTimeframe ?? timeframes?.[0]?.value ?? null,
  );

  useEffect(() => {
    if (!hasTf) return;
    const exists = timeframes.some((opt) => opt.value === activeTf);
    if (!exists && timeframes[0]) {
      setActiveTf(timeframes[0].value);
    }
  }, [timeframes, activeTf, hasTf]);

  useEffect(() => {
    if (!hasTf || !defaultTimeframe) return;
    if (defaultTimeframe !== activeTf && timeframes.some((opt) => opt.value === defaultTimeframe)) {
      setActiveTf(defaultTimeframe);
    }
  }, [defaultTimeframe, timeframes, hasTf, activeTf]);

  const activeConfig = useMemo(() => {
    if (!hasTf) return null;
    return timeframes.find((opt) => opt.value === activeTf) ?? timeframes[0] ?? null;
  }, [timeframes, activeTf, hasTf]);

  const metrics = useMemo(() => {
    if (!hasTf || !activeConfig?.metrics) {
      return { price, pctChange, tickChange, source, updatedAt };
    }
    const scoped = activeConfig.metrics;
    return {
      price: Number.isFinite(scoped.price) ? Number(scoped.price) : price,
      pctChange: Number.isFinite(scoped.pctChange) ? Number(scoped.pctChange) : pctChange,
      tickChange: Number.isFinite(scoped.tickChange) ? Number(scoped.tickChange) : tickChange,
      source: scoped.source ?? source,
      updatedAt: scoped.updatedAt ?? updatedAt,
    };
  }, [hasTf, activeConfig, price, pctChange, tickChange, source, updatedAt]);

  const handleSelect = (value) => {
    setActiveTf(value);
    onTimeframeChange?.(value);
  };

  useEffect(() => {
    markLive({
      value: Number.isFinite(price) ? Number(price) : null,
      delta: Number.isFinite(pctChange) ? Number(pctChange) : null,
      source,
      asOf: updatedAt ?? null,
    });
  }, [markLive, price, pctChange, source, updatedAt]);

  const label = useMemo(() => formatLabel(metrics.updatedAt ?? updatedAt), [metrics.updatedAt, updatedAt]);
  const priceText = Number.isFinite(metrics.price) ? fmtUsd(metrics.price) : '--';
  const pctText = formatPercent(metrics.pctChange);
  const pctTone =
    metrics.pctChange > 0
      ? 'delta-up'
      : metrics.pctChange < 0
      ? 'delta-down'
      : 'delta-flat';
  const tickText = formatTick(metrics.tickChange);
  const tickTone = Number.isFinite(metrics.tickChange)
    ? metrics.tickChange > 0
      ? 'delta-up'
      : metrics.tickChange < 0
      ? 'delta-down'
      : 'delta-flat'
    : 'delta-flat';

  return (
    <div className='kpi-shell kpi-live lift'>
      <div className='kpi-live-header'>
        <span className='kpi-live-badge'>
          <span className='live-dot' aria-hidden='true' />
          <span>{symbol.toUpperCase()} · {descriptor}</span>
        </span>
        <div className='kpi-live-controls'>
          {hasTf && (
            <div className='tf-switch tf-switch--compact'>
              {timeframes.map((opt) => (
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
          <span className='kpi-live-updated'>{label}</span>
        </div>
      </div>

      <div className='kpi-live-price num'>{priceText}</div>

      <div className='kpi-live-metrics'>
        <span className={`delta-pill ${pctTone}`}>{pctText}</span>
        <span className={`tick-chip ${tickTone}`}>{tickText}</span>
        <span className='kpi-live-source'>{metrics.source ?? source}</span>
      </div>
    </div>
  );
}
