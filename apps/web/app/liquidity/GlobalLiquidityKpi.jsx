'use client';

import { useMemo } from 'react';
import PolicyLiveKpi from './PolicyLiveKpi';

const SIGMA_FORMAT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

const DISPLAY_MINT = '#2ee6b8';

function getPointValue(point) {
  if (!point || typeof point !== 'object') return null;
  if (Number.isFinite(point.level)) return Number(point.level);
  if (Number.isFinite(point.value)) return Number(point.value);
  if (Number.isFinite(point.levelRaw)) return Number(point.levelRaw);
  return null;
}

function selectPointValue(point, selector) {
  if (!point || typeof point !== 'object') return null;
  if (typeof selector === 'function') {
    const value = selector(point);
    return Number.isFinite(value) ? Number(value) : null;
  }
  if (typeof selector === 'string') {
    const value = Number(point?.[selector]);
    return Number.isFinite(value) ? value : null;
  }
  return getPointValue(point);
}

function computeDelta(series, { lookback = 30, selector } = {}) {
  if (!Array.isArray(series) || series.length < lookback + 1) return null;
  const latest = series.at(-1);
  const compare = series[series.length - lookback - 1];
  const latestValue = selectPointValue(latest, selector);
  const compareValue = selectPointValue(compare, selector);
  if (!Number.isFinite(latestValue) || !Number.isFinite(compareValue)) return null;
  return {
    absolute: latestValue - compareValue,
    compareDate: compare?.date ?? null,
  };
}

function formatAsOf(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRegime(regime) {
  if (!regime) return '';
  switch (regime) {
    case 'EASE':
      return 'Ease';
    case 'PLATEAU':
      return 'Plateau';
    case 'RISK_OFF':
      return 'Risk-Off';
    default:
      return regime
        .toString()
        .replace(/[_-]/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());
  }
}

function formatSourceLabel(source) {
  if (!source) return '';
  return String(source)
    .split('+')
    .map((part) => {
      switch (part.trim()) {
        case 'liquidity-composite':
          return 'Liquidity composite';
        case 'global-m2-feed':
          return 'Global M2 feed';
        case 'mock-feed':
          return 'Mock feed';
        case 'bootstrap':
          return 'Bootstrap';
        case 'placeholder':
          return 'Placeholder';
        case 'stale-cache':
          return 'Stale cache';
        case 'fred':
          return 'FRED';
        case 'bis':
          return 'BIS';
        default:
          return part
            .replace(/[-_]/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
      }
    })
    .join(' · ');
}

function formatSigma(value) {
  if (!Number.isFinite(value)) return '—';
  const formatted = SIGMA_FORMAT.format(Math.abs(value));
  if (value > 0) return `+${formatted} σ`;
  if (value < 0) return `-${formatted} σ`;
  return `${formatted} σ`;
}

function resolveStatus({ loading, error, meta }) {
  if (error) return 'offline';
  if (loading && !meta) return 'pending';
  if (meta?.placeholder) return 'mock';
  if (meta?.stale) return 'stale';
  const source = String(meta?.source ?? '');
  if (source.includes('mock')) return 'mock';
  if (source.includes('placeholder') || source.includes('bootstrap')) return 'mock';
  return 'live';
}

function formatValue(value) {
  if (typeof value === 'string') return value;
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const formatted = SIGMA_FORMAT.format(Math.abs(num));
  if (num > 0) return `+${formatted} σ`;
  if (num < 0) return `-${formatted} σ`;
  return `${formatted} σ`;
}

function formatInputLabel(meta, key) {
  const inputs = meta?.config?.inputs ?? [];
  const match =
    Array.isArray(inputs) && inputs.find((entry) => entry?.key === key && entry?.description);
  if (match) return match.description;
  return key
    .toString()
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function buildTopDriverChip(breakdown, meta) {
  if (!breakdown || typeof breakdown !== 'object') return null;
  let best = null;
  for (const [key, value] of Object.entries(breakdown)) {
    const contribution = Number(value?.contribution);
    if (!Number.isFinite(contribution)) continue;
    if (!best || Math.abs(contribution) > Math.abs(best.contribution)) {
      best = {
        key,
        contribution,
        z: Number.isFinite(value?.z) ? Number(value.z) : null,
      };
    }
  }
  if (!best) return null;
  const label = formatInputLabel(meta, best.key);
  const direction = best.contribution > 0 ? '↑' : best.contribution < 0 ? '↓' : '•';
  const sigma = Number.isFinite(best.z) ? formatSigma(best.z) : null;
  return sigma ? `Driver ${direction} ${label} ${sigma}` : `Driver ${direction} ${label}`;
}

function buildWindowChip(window) {
  if (!window) return null;
  const points = Number(window.points);
  if (!Number.isFinite(points) || points <= 0) return null;
  return `Window ${points} obs`;
}

function extractSpark(meta) {
  if (!meta?.spark) return [];
  if (!Array.isArray(meta.spark)) return [];
  return meta.spark.filter(
    (point) => Number.isFinite(point?.value) && Number.isFinite(point?.ts),
  );
}

export default function GlobalLiquidityKpi({
  series,
  latest,
  meta,
  loading,
  error,
  className,
}) {
  const latestPoint = useMemo(() => {
    if (latest && typeof latest === 'object') return latest;
    if (!Array.isArray(series) || !series.length) return null;
    return series.at(-1) ?? null;
  }, [latest, series]);

  const latestValue = useMemo(() => getPointValue(latestPoint), [latestPoint]);

  const deltaStats = useMemo(() => computeDelta(series, { lookback: 30 }), [series]);
  const rawDeltaStats = useMemo(
    () => computeDelta(series, { lookback: 30, selector: 'levelRaw' }),
    [series],
  );

  const delta = useMemo(() => {
    if (!deltaStats) return null;
    const { absolute } = deltaStats;
    const sign = absolute > 0 ? 'up' : absolute < 0 ? 'down' : 'flat';
    return {
      sign,
      value: absolute,
      text: `${formatSigma(absolute)} · 30d`,
    };
  }, [deltaStats]);

  const rawDelta = useMemo(() => {
    if (!rawDeltaStats) return null;
    const { absolute } = rawDeltaStats;
    const sign = absolute > 0 ? 'up' : absolute < 0 ? 'down' : 'flat';
    return {
      sign,
      value: absolute,
      text: `${formatSigma(absolute)} · 30d`,
    };
  }, [rawDeltaStats]);

  const updatedLabel = useMemo(() => {
    if (error) return 'Offline';
    if (loading) return 'Refreshing…';
    const label =
      formatAsOf(meta?.generatedAt) ??
      formatAsOf(meta?.asOf) ??
      formatAsOf(meta?.timestamp);
    return label ? `Generated ${label}` : 'Awaiting feed';
  }, [meta, loading, error]);

  const chips = useMemo(() => {
    const out = [];
    const regime = latestPoint?.regime;
    if (regime) out.push(`Regime ${formatRegime(regime)}`);

    const delta7 = meta?.deltas?.smoothed?.d7;
    if (Number.isFinite(delta7)) out.push(`Δ7d ${formatSigma(delta7)}`);

    if (meta?.thresholds?.ease != null) {
      out.push(`Ease ≥ ${formatSigma(meta.thresholds.ease)}`);
    }
    if (meta?.thresholds?.riskOff != null) {
      out.push(`Risk-Off ≤ ${formatSigma(meta.thresholds.riskOff)}`);
    }

    const driverChip = buildTopDriverChip(meta?.breakdown, meta);
    if (driverChip) out.push(driverChip);

    const windowChip = buildWindowChip(meta?.window);
    if (windowChip) out.push(windowChip);

    if (meta?.placeholder) out.push('Placeholder feed');
    if (meta?.stale) out.push('Stale cache');
    if (error) out.push(`Error: ${error}`);
    return out;
  }, [latestPoint, meta, error]);

  const sourceLabel = useMemo(() => formatSourceLabel(meta?.source), [meta?.source]);

  const status = useMemo(
    () => resolveStatus({ loading, error, meta }),
    [loading, error, meta],
  );

  const sparkPoints = useMemo(() => extractSpark(meta), [meta]);

  const timeframes = useMemo(() => {
    if (!Number.isFinite(latestPoint?.levelRaw)) return null;
    return [
      { label: 'Smoothed', value: 'smoothed' },
      {
        label: 'Raw',
        value: 'raw',
        metrics: {
          value: Number(latestPoint.levelRaw),
          delta: rawDelta ?? undefined,
        },
      },
    ];
  }, [latestPoint, rawDelta]);

  const valueForDisplay = useMemo(() => {
    if (loading && !Number.isFinite(latestValue)) return 'Loading…';
    if (error && !Number.isFinite(latestValue)) return 'Offline';
    return latestValue;
  }, [latestValue, loading, error]);

  return (
    <div className={className}>
      <PolicyLiveKpi
        label='Liquidity Navigator'
        descriptor='Composite Liquidity Signal'
        status={status}
        value={valueForDisplay}
        delta={!loading && !error ? delta ?? undefined : undefined}
        chips={chips.length ? chips : undefined}
        source={sourceLabel}
        updatedLabel={updatedLabel}
        valueFormatter={formatValue}
        spark={sparkPoints}
        sparkColor={DISPLAY_MINT}
        timeframes={timeframes ?? undefined}
        defaultTimeframe={timeframes ? 'smoothed' : undefined}
      />
    </div>
  );
}
