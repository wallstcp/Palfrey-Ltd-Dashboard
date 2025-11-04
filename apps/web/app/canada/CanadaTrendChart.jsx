'use client';

import { useMemo, useState } from 'react';
import SmartLineChart from '../components/charts/SmartLineChart';

function toEpoch(entry, index) {
  if (!entry) return Number.NaN;
  const candidate = entry.ts ?? entry.t ?? entry.date ?? entry.time ?? entry.x;
  if (candidate == null) return index;
  if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  const parsed = Date.parse(candidate);
  return Number.isFinite(parsed) ? parsed : index;
}

function normalizeSeries(series) {
  if (!Array.isArray(series)) return [];
  return series
    .map((entry, index) => {
      const ts = toEpoch(entry, index);
      const value = Number(entry?.value ?? entry?.y ?? entry?.close ?? entry?.price);
      if (!Number.isFinite(ts) || !Number.isFinite(value)) return null;
      return { ts, value };
    })
    .filter(Boolean)
    .sort((a, b) => a.ts - b.ts);
}

function formatValue(value, config) {
  if (!Number.isFinite(value)) return '—';
  const decimals = Number.isFinite(config?.decimals) ? config.decimals : 2;
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${config?.prefix ?? ''}${formatted}${config?.suffix ?? ''}`;
}

function formatDelta(value, config) {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const decimals = Number.isFinite(config?.decimals) ? config.decimals : abs >= 1 ? 2 : 3;
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${config?.prefix ?? ''}${formatted}${config?.suffix ?? ''}`;
}

function formatPercent(value, config) {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const decimals = Number.isFinite(config?.decimals) ? config.decimals : abs >= 1 ? 2 : 3;
  const formatted = abs.toFixed(decimals);
  const prefix = config?.prefix ?? '';
  const suffix = config?.suffix ?? '%';
  return `${sign}${prefix}${formatted}${suffix}`;
}

function buildTrend(series, windowSize) {
  if (!Array.isArray(series) || series.length === 0) return [];
  const size = Number.isFinite(windowSize) && windowSize > 1 ? Math.floor(windowSize) : 0;
  if (size <= 1) return [];
  const buffer = [];
  let sum = 0;
  const out = [];
  for (const point of series) {
    if (!Number.isFinite(point?.value)) continue;
    buffer.push(point.value);
    sum += point.value;
    if (buffer.length > size) {
      sum -= buffer.shift();
    }
    if (buffer.length === size) {
      out.push({ ts: point.ts, value: Number((sum / buffer.length).toFixed(3)) });
    }
  }
  return out;
}

function describeRange(range) {
  if (!range) return 'Selected window';
  return range.copy ?? range.label ?? range.k ?? 'Selected window';
}

export default function CanadaTrendChart({
  title,
  subtitle,
  data = [],
  ranges = [],
  defaultRange,
  valueFormat,
  percentFormat,
  tooltipAccent,
  trendWindows = {},
  statusLabel,
  statusTone = 'mock',
  footer,
}) {
  const firstKey = ranges?.[0]?.k ?? 'ALL';
  const [activeRange, setActiveRange] = useState(defaultRange ?? firstKey);

  const normalized = useMemo(() => normalizeSeries(data), [data]);

  const rangeMap = useMemo(() => {
    const map = {};
    ranges.forEach((range) => {
      if (range?.k) map[range.k] = range;
    });
    return map;
  }, [ranges]);

  const frameSeries = useMemo(() => {
    if (!normalized.length) return [];
    const cfg = rangeMap[activeRange];
    const windowMs = cfg?.ms;
    if (!Number.isFinite(windowMs) || windowMs <= 0) {
      return normalized.slice();
    }
    const latestTs = normalized.at(-1)?.ts ?? Date.now();
    const cutoff = latestTs - windowMs;
    return normalized.filter((point) => point.ts >= cutoff);
  }, [normalized, activeRange, rangeMap]);

  const anchor = frameSeries[0]?.value ?? null;

  const stats = useMemo(() => {
    if (!frameSeries.length) return null;
    let high = Number.NEGATIVE_INFINITY;
    let low = Number.POSITIVE_INFINITY;
    let highPoint = null;
    let lowPoint = null;
    for (const point of frameSeries) {
      const val = Number(point?.value);
      if (!Number.isFinite(val)) continue;
      if (val > high) {
        high = val;
        highPoint = point;
      }
      if (val < low) {
        low = val;
        lowPoint = point;
      }
    }
    const open = Number(frameSeries[0]?.value);
    const close = Number(frameSeries.at(-1)?.value);
    const change =
      Number.isFinite(close) && Number.isFinite(open) ? close - open : null;
    const pct =
      Number.isFinite(open) && open !== 0 && Number.isFinite(change)
        ? (change / Math.abs(open)) * 100
        : null;
    const spread =
      Number.isFinite(high) && Number.isFinite(low) ? high - low : null;
    return {
      open,
      high: Number.isFinite(high) ? high : open,
      low: Number.isFinite(low) ? low : open,
      close,
      change,
      pct,
      spread,
      highPoint,
      lowPoint,
    };
  }, [frameSeries]);

  const annotations = useMemo(() => {
    if (!frameSeries.length) return [];
    const dots = [];
    if (Number.isFinite(anchor)) {
      dots.push({
        ts: frameSeries[0]?.ts ?? Date.now(),
        value: anchor,
        label: `${activeRange?.toUpperCase?.() ?? 'Frame'} open`,
        color: '#38bdf8',
      });
    }
    if (stats?.highPoint && Number.isFinite(stats.highPoint.value)) {
      dots.push({
        ts: stats.highPoint.ts,
        value: stats.highPoint.value,
        label: 'High',
        color: '#facc15',
      });
    }
    if (stats?.lowPoint && Number.isFinite(stats.lowPoint.value)) {
      dots.push({
        ts: stats.lowPoint.ts,
        value: stats.lowPoint.value,
        label: 'Low',
        color: '#f97316',
      });
    }
    return dots;
  }, [frameSeries, anchor, stats, activeRange]);

  const trendSeries = useMemo(() => {
    const windowSize =
      Number.isFinite(trendWindows?.[activeRange])
        ? trendWindows[activeRange]
        : trendWindows?.default;
    return buildTrend(frameSeries, windowSize);
  }, [frameSeries, activeRange, trendWindows]);

  const statItems = useMemo(() => {
    if (!stats) return [];
    return [
      { key: 'open', label: 'Open', value: stats.open },
      { key: 'high', label: 'High', value: stats.high },
      { key: 'low', label: 'Low', value: stats.low },
      {
        key: 'close',
        label: 'Last',
        value: stats.close,
        delta: stats.change,
        pct: stats.pct,
      },
    ];
  }, [stats]);

  const rangeSummary = useMemo(() => {
    if (!stats) return null;
    if (!Number.isFinite(stats.low) || !Number.isFinite(stats.high)) return null;
    return {
      low: stats.low,
      high: stats.high,
      spread: stats.spread,
    };
  }, [stats]);

  const changeText = formatPercent(stats?.pct, percentFormat);
  const deltaText = formatDelta(stats?.change, valueFormat);
  const deltaTone =
    Number.isFinite(stats?.change) && stats.change !== 0
      ? stats.change > 0
        ? 'delta-up'
        : 'delta-down'
      : 'delta-flat';
  const pctTone =
    Number.isFinite(stats?.pct) && stats.pct !== 0
      ? stats.pct > 0
        ? 'delta-up'
        : 'delta-down'
      : 'delta-flat';

  const rangeLabel = describeRange(rangeMap[activeRange]);

  return (
    <div className='kpi-shell chart-kpi lift'>
      <header className='chart-kpi__header'>
        <div className='chart-kpi__title'>
          <span className='live-dot chart-kpi__dot' aria-hidden='true' />
          <div className='chart-kpi__title-copy'>
            <h3 className='chart-kpi__title-main'>{title}</h3>
            {subtitle && <p className='chart-kpi__subtitle'>{subtitle}</p>}
          </div>
        </div>
        <div className='chart-kpi__meta chart-kpi__meta--inline'>
          <div className='chart-kpi__meta-block'>
            <span className='chart-kpi__meta-label'>Change</span>
            <span className={`delta-pill ${pctTone}`}>{changeText}</span>
          </div>
          <div className='chart-kpi__meta-block'>
            <span className='chart-kpi__meta-label'>Delta</span>
            <span className={`tick-chip ${deltaTone}`}>{deltaText}</span>
          </div>
          <div className='chart-kpi__meta-block chart-kpi__meta-block--description'>
            <span className='chart-kpi__meta-label'>Frame</span>
            <span className='chart-kpi__meta-value'>{rangeLabel}</span>
          </div>
        </div>
      </header>

      <div className='chart-kpi__body'>
        <SmartLineChart
          data={normalized}
          height={320}
          enableRanges
          ranges={ranges}
          activeRange={activeRange}
          onRangeChange={setActiveRange}
          rangeLabel='Frame'
          showGrid
          valueFormatter={(value) => formatValue(value, valueFormat)}
          status={statusLabel}
          statusTone={statusTone}
          annotations={annotations}
          showCursor
          anchorValue={anchor}
          anchorLabel='Frame open'
          secondarySeries={trendSeries}
          tooltipAccent={tooltipAccent}
        />
        {statItems.length > 0 && (
          <div className='chart-kpi__stats'>
            {statItems.map((item) => (
              <div key={item.key} className='chart-kpi__stat'>
                <span className='chart-kpi__stat-label'>{item.label}</span>
                <span className='chart-kpi__stat-value'>
                  {Number.isFinite(item.value)
                    ? formatValue(item.value, valueFormat)
                    : '—'}
                </span>
                {Number.isFinite(item.delta) && (
                  <span
                    className={`chart-kpi__stat-delta ${
                      item.delta > 0
                        ? 'chart-kpi__stat-delta--up'
                        : item.delta < 0
                        ? 'chart-kpi__stat-delta--down'
                        : ''
                    }`}
                  >
                    {formatDelta(item.delta, valueFormat)}
                    {Number.isFinite(item.pct) && (
                      <span className='chart-kpi__stat-delta-pct'>
                        {formatPercent(item.pct, percentFormat)}
                      </span>
                    )}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {rangeSummary && (
          <div className='chart-kpi__range'>
            <span className='chart-kpi__range-label'>Range</span>
            <span className='chart-kpi__range-values'>
              {formatValue(rangeSummary.low, valueFormat)} → {' '}
              {formatValue(rangeSummary.high, valueFormat)}
            </span>
            {Number.isFinite(rangeSummary.spread) && (
              <span className='chart-kpi__range-spread'>
                Δ {formatValue(rangeSummary.spread, valueFormat)}
              </span>
            )}
          </div>
        )}
        <div className='chart-kpi__footer'>
          {footer && <span>{footer}</span>}
        </div>
      </div>
    </div>
  );
}
