'use client';

import { useBtcLive } from './BtcLiveContext.js';
import { fmtUsd } from '../lib/btc_vs_m2';
import { useBtcRange, BTC_FRAMES } from './BtcRangeContext.js';

function formatPercent(value) {
  if (!Number.isFinite(value)) return '--';
  const abs = Math.abs(value);
  const decimals =
    abs >= 10 ? 2 :
    abs >= 1  ? 2 :
    abs >= 0.1 ? 3 :
    abs >= 0.01 ? 4 :
    abs >= 0.001 ? 5 : 6;
  const fixed = abs.toFixed(decimals);
  const prefix = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${prefix}${fixed}%`;
}

function formatTick(diff) {
  if (!Number.isFinite(diff)) return '--';
  const abs = Math.abs(diff);
  const minimumFractionDigits = abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  let maximumFractionDigits = abs >= 1000 ? 0 : abs >= 10 ? 2 : 4;
  if (maximumFractionDigits < minimumFractionDigits) {
    maximumFractionDigits = minimumFractionDigits;
  }
  return `${diff > 0 ? '+' : diff < 0 ? '-' : ''}$${abs.toLocaleString(undefined, {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
}

export default function BtcLiveKpi() {
  const { price, updatedAt } = useBtcLive() ?? {};
  const rangeCtx = useBtcRange();

  const frames = rangeCtx?.frames ?? BTC_FRAMES;
  const activeFrame = rangeCtx?.activeFrame ?? frames[0].value;
  const setActiveFrame = rangeCtx?.setActiveFrame ?? (() => {});
  const activeSnapshot = rangeCtx?.activeSnapshot ?? { pct: null, diff: null, source: 'coingecko' };

  const pctText = formatPercent(activeSnapshot.pct);
  const pctTone =
    Number.isFinite(activeSnapshot.pct)
      ? activeSnapshot.pct > 0
        ? 'delta-up'
        : activeSnapshot.pct < 0
        ? 'delta-down'
        : 'delta-flat'
      : 'delta-flat';

  const tickText = formatTick(activeSnapshot.diff);
  const tickTone =
    Number.isFinite(activeSnapshot.diff)
      ? activeSnapshot.diff > 0
        ? 'delta-up'
        : activeSnapshot.diff < 0
        ? 'delta-down'
        : 'delta-flat'
      : 'delta-flat';

  const liveLabel = updatedAt ? `@ ${updatedAt}` : 'linking…';
  const priceText = Number.isFinite(price) ? fmtUsd(price) : '--';
  const source = activeSnapshot.source || 'coingecko';

  return (
    <div className='kpi-shell kpi-live lift'>
      <div className='kpi-live-header'>
        <span className='kpi-live-badge'>
          <span className='live-dot' aria-hidden='true' />
          <span>BTC · Live Spot</span>
        </span>
        <div className='kpi-live-controls'>
          <div className='tf-switch tf-switch--compact'>
            {frames.map((frame) => (
              <button
                key={frame.value}
                type='button'
                className={`tf-chip${activeFrame === frame.value ? ' tf-chip--active' : ''}`}
                onClick={() => setActiveFrame(frame.value)}
              >
                {frame.label}
              </button>
            ))}
          </div>
          <span className='kpi-live-updated'>{liveLabel}</span>
        </div>
      </div>

      <div className='kpi-live-price num'>{priceText}</div>

      <div className='kpi-live-metrics'>
        <span className={`delta-pill ${pctTone}`}>{pctText}</span>
        <span className={`tick-chip ${tickTone}`}>{tickText}</span>
        <span className='kpi-live-source'>{source}</span>
      </div>
    </div>
  );
}
