'use client';

import { useMemo } from 'react';
import SmartLineChart from '../components/charts/SmartLineChart';
import { useBtcRange } from './BtcRangeContext.js';
import { useBtcLive } from './BtcLiveContext.js';
import { formatPercent, formatTick, formatPrice } from './chartFormatters.js';

const FRAME_COPY = {
  '24h': '24-hour minute bars',
  '7d': '7-day snapshot',
  '30d': '30-day snapshot',
};

function getStatusTone(label) {
  if (!label) return 'live';
  const lower = String(label).toLowerCase();
  if (lower.includes('mock')) return 'mock';
  if (
    lower.includes('cache') ||
    lower.includes('fallback') ||
    lower.includes('stale') ||
    lower.includes('unavailable') ||
    lower.includes('offline')
  ) {
    return 'stale';
  }
  return 'live';
}

export default function LiveBtcChart() {
  const rangeCtx = useBtcRange();
  const { price, updatedAt } = useBtcLive() ?? {};

  const frames = rangeCtx?.frames ?? [];
  const frameMeta = rangeCtx?.frameMeta ?? {};
  const chartRanges = useMemo(
    () =>
      frames.map((frame) => ({
        k: frame.value,
        label: frame.label ?? frame.value.toUpperCase(),
        ms: Math.max(frame.days ?? 1, 1) * 24 * 60 * 60 * 1000,
      })),
    [frames],
  );
  const activeFrame = rangeCtx?.activeFrame ?? frames[0]?.value ?? '24h';
  const setActiveFrame = rangeCtx?.setActiveFrame ?? (() => {});
  const seriesMap = rangeCtx?.seriesMap ?? {};
  const loadingMap = rangeCtx?.loading ?? {};
  const errors = rangeCtx?.errors ?? {};
  const reloadFrame = rangeCtx?.reloadFrame;
  const snapshot = rangeCtx?.activeSnapshot;
  const sourceLabel = snapshot?.source ?? rangeCtx?.sourceLabel ?? 'coingecko';
  const baseline = frameMeta?.[activeFrame]?.baseline;

  const baseSeries = seriesMap[activeFrame] ?? [];
  const chartSeries = useMemo(() => {
    const cooked = (baseSeries || [])
      .map((point) => ({
        ts: Number(point?.ts ?? point?.x ?? 0),
        value: Number(point?.value ?? point?.y ?? NaN),
      }))
      .filter((point) => Number.isFinite(point.ts) && Number.isFinite(point.value));

    if (Number.isFinite(price)) {
      const last = cooked.at(-1);
      const now = Date.now();
      if (!last || now - last.ts > 15_000 || Math.abs(last.value - price) > 0.25) {
        cooked.push({ ts: now, value: price });
      } else {
        cooked[cooked.length - 1] = { ts: now, value: price };
      }
    }
    return cooked;
  }, [baseSeries, price]);

  const trendSeries = useMemo(() => {
    if (!chartSeries.length) return [];
    const window =
      activeFrame === '24h' ? 18 : activeFrame === '7d' ? 24 : 36;
    if (window <= 2) return [];
    const points = [];
    const buffer = [];
    let sum = 0;
    for (const point of chartSeries) {
      if (!Number.isFinite(point?.value)) continue;
      buffer.push(point.value);
      sum += point.value;
      if (buffer.length > window) {
        sum -= buffer.shift();
      }
      if (buffer.length === window) {
        points.push({
          ts: point.ts,
          value: Number((sum / buffer.length).toFixed(2)),
        });
      }
    }
    return points;
  }, [chartSeries, activeFrame]);

  const chartStats = useMemo(() => {
    if (!chartSeries.length) return null;
    const open =
      Number.isFinite(baseline) && baseline !== null
        ? Number(baseline)
        : chartSeries[0]?.value ?? null;
    let high = Number.NEGATIVE_INFINITY;
    let low = Number.POSITIVE_INFINITY;
    let highPoint = null;
    let lowPoint = null;
    for (const point of chartSeries) {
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
    if (!Number.isFinite(high)) high = open ?? null;
    if (!Number.isFinite(low)) low = open ?? null;
    const close = chartSeries.at(-1)?.value ?? open ?? null;
    const change =
      Number.isFinite(close) && Number.isFinite(open) ? close - open : null;
    const pct =
      Number.isFinite(open) && open !== 0 && Number.isFinite(change)
        ? (change / Math.abs(open)) * 100
        : null;
    const range =
      Number.isFinite(high) && Number.isFinite(low) ? high - low : null;
    return {
      open,
      high,
      low,
      close,
      change,
      pct,
      range,
      highPoint,
      lowPoint,
    };
  }, [chartSeries, baseline]);

  const statItems = useMemo(() => {
    if (!chartStats) return [];
    const items = [
      { key: 'open', label: 'Open', value: chartStats.open },
      { key: 'high', label: 'High', value: chartStats.high },
      { key: 'low', label: 'Low', value: chartStats.low },
      {
        key: 'close',
        label: 'Last',
        value: chartStats.close,
        delta: chartStats.change,
        pct: chartStats.pct,
      },
    ];
    return items;
  }, [chartStats]);

  const rangeSummary = useMemo(() => {
    if (!chartStats) return null;
    if (!Number.isFinite(chartStats.low) || !Number.isFinite(chartStats.high)) return null;
    const spread =
      Number.isFinite(chartStats.range) && chartStats.range >= 0
        ? chartStats.range
        : null;
    return {
      low: chartStats.low,
      high: chartStats.high,
      spread,
    };
  }, [chartStats]);

  const pctText = formatPercent(snapshot?.pct);
  const tickText = formatTick(snapshot?.diff);
  const pctTone =
    Number.isFinite(snapshot?.pct) && snapshot.pct !== 0
      ? snapshot.pct > 0
        ? 'delta-up'
        : 'delta-down'
      : 'delta-flat';
  const tickTone =
    Number.isFinite(snapshot?.diff) && snapshot.diff !== 0
      ? snapshot.diff > 0
        ? 'delta-up'
        : 'delta-down'
      : 'delta-flat';

  const isLoading = Boolean(loadingMap[activeFrame]);
  const err = errors[activeFrame];
  const description = FRAME_COPY[activeFrame] ?? 'Historical window';
  const statusTone = getStatusTone(sourceLabel);
  const statusLabel = updatedAt
    ? `Updated ${updatedAt} · ${sourceLabel}`
    : `Source · ${sourceLabel}`;
  const annotations = useMemo(() => {
    if (!chartSeries.length) return [];
    const markers = [];
    const anchor =
      Number.isFinite(baseline) && baseline !== null
        ? Number(baseline)
        : chartSeries[0]?.value;
    if (Number.isFinite(anchor)) {
      const label =
        activeFrame === '24h'
          ? 'Open · 24h'
          : activeFrame === '7d'
          ? 'Open · 7d'
          : activeFrame === '30d'
          ? 'Open · 30d'
          : 'Open';
      markers.push({
        ts: chartSeries[0]?.ts ?? Date.now(),
        value: anchor,
        label,
        color: '#38bdf8',
      });
    }
    if (chartStats?.highPoint && Number.isFinite(chartStats.highPoint.value)) {
      markers.push({
        ts: chartStats.highPoint.ts,
        value: chartStats.highPoint.value,
        label: 'Session high',
        color: '#facc15',
      });
    }
    if (chartStats?.lowPoint && Number.isFinite(chartStats.lowPoint.value)) {
      markers.push({
        ts: chartStats.lowPoint.ts,
        value: chartStats.lowPoint.value,
        label: 'Session low',
        color: '#f97316',
      });
    }
    return markers;
  }, [chartSeries, activeFrame, baseline, chartStats]);

  return (
    <div className='kpi-shell chart-kpi lift'>
      <div className='chart-kpi__header'>
        <div className='chart-kpi__title'>
          <span className='live-dot chart-kpi__dot' aria-hidden='true' />
          <div className='chart-kpi__title-copy'>
            <h3 className='chart-kpi__title-main'>BTC · Live Chart</h3>
            <p className='chart-kpi__subtitle'>{statusLabel}</p>
          </div>
        </div>
        <div className='chart-kpi__header-right'>
          <div className='chart-kpi__controls'>
            {reloadFrame && (
              <button type='button' className='tf-chip' onClick={() => reloadFrame(activeFrame)}>
                Refresh
              </button>
            )}
          </div>
          <div className='chart-kpi__meta chart-kpi__meta--inline'>
            <div className='chart-kpi__meta-block'>
              <span className='chart-kpi__meta-label'>Change</span>
              <span className={`delta-pill ${pctTone}`}>{pctText}</span>
            </div>
            <div className='chart-kpi__meta-block'>
              <span className='chart-kpi__meta-label'>Delta</span>
              <span className={`tick-chip ${tickTone}`}>{tickText}</span>
            </div>
            <div className='chart-kpi__meta-block chart-kpi__meta-block--description'>
              <span className='chart-kpi__meta-label'>Frame</span>
              <span className='chart-kpi__meta-value'>{description}</span>
            </div>
          </div>
        </div>
      </div>

      <div className='chart-kpi__body'>
        {isLoading && <div className='chart-kpi__loading'>Loading…</div>}
        <SmartLineChart
          data={chartSeries}
          height={320}
          enableRanges
          ranges={chartRanges}
          activeRange={activeFrame}
          onRangeChange={setActiveFrame}
          rangeLabel='Frame'
          showGrid
          valueFormatter={formatPrice}
          status={statusLabel}
          statusTone={statusTone}
          annotations={annotations}
          showCursor
          anchorValue={baseline}
          anchorLabel='Frame open'
          secondarySeries={trendSeries}
        />
        {chartStats && statItems.length > 0 && (
          <div className='chart-kpi__stats'>
            {statItems.map((item) => (
              <div key={item.key} className='chart-kpi__stat'>
                <span className='chart-kpi__stat-label'>{item.label}</span>
                <span className='chart-kpi__stat-value'>
                  {Number.isFinite(item.value) ? formatPrice(item.value) : '—'}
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
                    {formatTick(item.delta)}
                    {Number.isFinite(item.pct) && (
                      <span className='chart-kpi__stat-delta-pct'>
                        {formatPercent(item.pct)}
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
              {formatPrice(rangeSummary.low)} → {formatPrice(rangeSummary.high)}
            </span>
            {Number.isFinite(rangeSummary.spread) && (
              <span className='chart-kpi__range-spread'>
                Δ {formatPrice(rangeSummary.spread)}
              </span>
            )}
          </div>
        )}
      </div>
      {err && <div className='chart-kpi__error'>{err}</div>}
    </div>
  );
}
