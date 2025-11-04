'use client';

import { useEffect, useMemo, useState } from 'react';

const STATUS_DOT = {
  live: { background: '#22c55e', boxShadow: '0 0 12px rgba(34,197,94,0.55)' },
  stale: { background: '#facc15', boxShadow: '0 0 12px rgba(250,204,21,0.45)' },
  mock: { background: '#a855f7', boxShadow: '0 0 12px rgba(168,85,247,0.45)' },
  offline: { background: '#f87171', boxShadow: '0 0 12px rgba(248,113,113,0.5)' },
  pending: { background: 'rgba(148,163,184,0.85)', boxShadow: '0 0 10px rgba(148,163,184,0.45)' },
};

function sanitizeSpark(spark) {
  if (!Array.isArray(spark)) return [];
  return spark
    .map((point) => {
      const value = Number(point?.value);
      const ts =
        typeof point?.ts === 'number' && Number.isFinite(point.ts)
          ? point.ts
          : Date.parse(point?.date ?? '');
      if (!Number.isFinite(value) || Number.isNaN(ts)) return null;
      return { value, ts };
    })
    .filter(Boolean);
}

function buildSparkGeometry(points, width = 220, height = 52) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const valid = points.filter((point) => Number.isFinite(point.value));
  if (valid.length < 2) return null;
  const min = Math.min(...valid.map((point) => point.value));
  const max = Math.max(...valid.map((point) => point.value));
  const span = max - min || 1e-6;
  const step = width / Math.max(1, valid.length - 1);
  const coords = valid.map((point, index) => {
    const x = index * step;
    const normalized = (point.value - min) / span;
    const y = height - normalized * height;
    return { x, y };
  });
  const linePath = coords
    .map((coord, index) =>
      `${index === 0 ? 'M' : 'L'}${coord.x.toFixed(2)},${coord.y.toFixed(2)}`,
    )
    .join(' ');
  const areaPath = `${linePath} L ${coords.at(-1).x.toFixed(
    2,
  )},${height.toFixed(2)} L 0,${height.toFixed(2)} Z`;
  return { width, height, linePath, areaPath };
}

function Sparkline({ points, color = '#22c55e' }) {
  const geometry = useMemo(() => buildSparkGeometry(points), [points]);
  if (!geometry) return null;
  const { width, height, linePath, areaPath } = geometry;
  return (
    <div className='kpi-live-spark' style={{ '--spark-color': color }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio='none'
        role='img'
        aria-label='Sparkline'
      >
        <path className='spark-area' d={areaPath} />
        <path className='spark-line' d={linePath} />
      </svg>
    </div>
  );
}

function coerceArray(value) {
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
      .filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function defaultValueFormatter(value) {
  if (typeof value === 'string' && value.trim()) return value;
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const decimals = Math.abs(num) < 1 ? 4 : 2;
  return `${num.toFixed(decimals)}%`;
}

function formatPercent(rawPct = 0) {
  const pct = Number(rawPct);
  if (!Number.isFinite(pct)) return '';
  const abs = Math.abs(pct);
  const decimals =
    abs >= 1
      ? 2
      : abs >= 0.1
      ? 3
      : abs >= 0.01
      ? 4
      : abs >= 0.001
      ? 5
      : 6;
  const formatted = abs.toFixed(decimals);
  const signed = pct > 0 ? `+${formatted}` : pct < 0 ? `-${formatted}` : formatted;
  return `${signed}%`;
}

function buildDeltaMeta(delta) {
  if (delta == null) return null;

  if (typeof delta === 'string') {
    const text = delta.trim();
    if (!text) return null;
    return { text, tone: 'delta-flat' };
  }

  if (typeof delta === 'number') {
    if (!Number.isFinite(delta)) return null;
    const prefix = delta > 0 ? '+' : delta < 0 ? '-' : '';
    return {
      text: `Δ ${prefix}${Math.abs(delta).toFixed(2)} pp`,
      tone: delta > 0 ? 'delta-up' : delta < 0 ? 'delta-down' : 'delta-flat',
    };
  }

  if (typeof delta === 'object') {
    const textCandidate =
      typeof delta.text === 'string' && delta.text.trim()
        ? delta.text.trim()
        : Number.isFinite(delta.value)
        ? `Δ ${delta.value > 0 ? '+' : delta.value < 0 ? '-' : ''}${Math.abs(delta.value).toFixed(2)} pp`
        : Number.isFinite(delta.pct)
        ? `Δ ${formatPercent(delta.pct)}`
        : '';

    if (!textCandidate) return null;

    const sign =
      delta.sign ??
      (Number.isFinite(delta.value)
        ? delta.value > 0
          ? 'up'
          : delta.value < 0
          ? 'down'
          : 'flat'
        : Number.isFinite(delta.pct)
        ? delta.pct > 0
          ? 'up'
          : delta.pct < 0
          ? 'down'
          : 'flat'
        : 'flat');

    const tone = sign === 'up' ? 'delta-up' : sign === 'down' ? 'delta-down' : 'delta-flat';
    return { text: textCandidate, tone };
  }

  return null;
}

function resolveStatusStyle(status) {
  return STATUS_DOT[status] ?? STATUS_DOT.pending;
}

export default function PolicyLiveKpi({
  label,
  descriptor = 'Policy Rate',
  status = 'pending',
  value,
  delta,
  chips,
  source,
  updatedLabel,
  timeframes,
  defaultTimeframe,
  onTimeframeChange,
  valueFormatter = defaultValueFormatter,
  spark,
  sparkColor = '#22c55e',
}) {
  const frames = Array.isArray(timeframes) ? timeframes : [];
  const hasFrames = frames.length > 0;
  const [activeFrame, setActiveFrame] = useState(
    () => defaultTimeframe ?? frames[0]?.value ?? null,
  );

  useEffect(() => {
    if (!hasFrames) return;
    if (!frames.some((frame) => frame.value === activeFrame)) {
      setActiveFrame(frames[0]?.value ?? null);
    }
  }, [frames, hasFrames, activeFrame]);

  useEffect(() => {
    if (!hasFrames || !defaultTimeframe) return;
    if (frames.some((frame) => frame.value === defaultTimeframe)) {
      setActiveFrame(defaultTimeframe);
    }
  }, [hasFrames, frames, defaultTimeframe]);

  const activeConfig = useMemo(() => {
    if (!hasFrames) return null;
    return frames.find((frame) => frame.value === activeFrame) ?? frames[0] ?? null;
  }, [frames, hasFrames, activeFrame]);

  const baseMetrics = useMemo(
    () => ({
      value,
      delta,
      chips: coerceArray(chips),
      source,
      updatedLabel,
    }),
    [value, delta, chips, source, updatedLabel],
  );

  const metrics = useMemo(() => {
    if (!hasFrames || !activeConfig?.metrics) return baseMetrics;
    const scoped = activeConfig.metrics;
    const scopedChips = coerceArray(scoped.chips ?? scoped.hints ?? scoped.tags);
    return {
      value: scoped.value ?? baseMetrics.value,
      delta: scoped.delta ?? baseMetrics.delta,
      chips: scopedChips.length ? scopedChips : baseMetrics.chips,
      source: scoped.source ?? baseMetrics.source,
      updatedLabel: scoped.updatedLabel ?? scoped.asOf ?? baseMetrics.updatedLabel,
    };
  }, [hasFrames, activeConfig, baseMetrics]);

  const displayValue = valueFormatter(metrics.value);
  const deltaMeta = buildDeltaMeta(metrics.delta);
  const metaChips = coerceArray(metrics.chips);
  const resolvedSource = metrics.source ?? '';
  const resolvedUpdated = metrics.updatedLabel ?? '';
  const sparkPoints = useMemo(() => sanitizeSpark(spark), [spark]);
  const hasSpark = sparkPoints.length >= 2;

  const badgeLabel = descriptor ? `${label} · ${descriptor}` : label;
  const dotStyle = resolveStatusStyle(status);

  const handleSelect = (frameValue) => {
    setActiveFrame(frameValue);
    onTimeframeChange?.(frameValue);
  };

  return (
    <div className='kpi-shell kpi-live lift'>
      <div className='kpi-live-header'>
        <span className='kpi-live-badge'>
          <span className='live-dot' style={dotStyle} aria-hidden='true' />
          <span>{badgeLabel}</span>
        </span>
        <div className='kpi-live-controls'>
          {hasFrames && (
            <div className='tf-switch tf-switch--compact'>
              {frames.map((frame) => (
                <button
                  key={frame.value}
                  type='button'
                  className={`tf-chip${frame.value === (activeConfig?.value ?? activeFrame) ? ' tf-chip--active' : ''}`}
                  onClick={() => handleSelect(frame.value)}
                >
                  {frame.label}
                </button>
              ))}
            </div>
          )}
          {resolvedUpdated && <span className='kpi-live-updated'>{resolvedUpdated}</span>}
        </div>
      </div>

      <div className='kpi-live-price num'>{displayValue}</div>
      {hasSpark && <Sparkline points={sparkPoints} color={sparkColor} />}

      <div className='kpi-live-metrics'>
        <div className='kpi-live-chipline'>
          {deltaMeta?.text && (
            <span className={`delta-pill ${deltaMeta.tone}`}>{deltaMeta.text}</span>
          )}
          {metaChips.map((chip, idx) => (
            <span key={`${activeFrame ?? 'base'}-${idx}-${chip}`} className='tick-chip'>
              {chip}
            </span>
          ))}
        </div>
        {resolvedSource && <span className='kpi-live-source'>{resolvedSource}</span>}
      </div>
    </div>
  );
}
