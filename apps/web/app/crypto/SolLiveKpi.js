'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSolLive } from './SolLiveContext.js';
import { fmtUsd } from '../lib/btc_vs_m2';
import { pushToast } from '../components/Toast';

const FRAMES = [
  { value: '24h', label: '24h', days: 1 },
  { value: '7d', label: '7d', days: 7 },
  { value: '30d', label: '30d', days: 30 },
];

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

function deriveSnapshot(latest, baseline) {
  if (!Number.isFinite(latest) || !Number.isFinite(baseline) || baseline === 0) {
    return { pct: null, diff: null };
  }
  const diff = latest - baseline;
  const pct = (diff / Math.abs(baseline)) * 100;
  return { pct, diff };
}

function formatPrice(value) {
  if (!Number.isFinite(value)) return '--';
  if (Math.abs(value) >= 1000) {
    return fmtUsd(value);
  }
  return `$${Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function SolLiveKpi() {
  const { price, delta, delta24h, updatedAt } = useSolLive() ?? {};

  const [dayChange, setDayChange] = useState(null);
  const [sourceLabel, setSourceLabel] = useState('coingecko');
  const [activeFrame, setActiveFrame] = useState(FRAMES[0].value);
  const [frameData, setFrameData] = useState({});

  const lastPriceRef = useRef(null);
  const loadedFramesRef = useRef({});
  const inflightRef = useRef({});

  useEffect(() => {
    if (!Number.isFinite(price)) return;
    lastPriceRef.current = price;
  }, [price]);

  useEffect(() => {
    function handle(evt) {
      const detail = evt?.detail ?? {};
      if (Number.isFinite(detail?.delta24h)) setDayChange(Number(detail.delta24h));
      if (typeof detail?.source === 'string') setSourceLabel(detail.source);
    }
    window.addEventListener('sol:ticker24', handle);
    return () => window.removeEventListener('sol:ticker24', handle);
  }, []);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const res = await fetch('/api/sol', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (stop) return;
        if (Number.isFinite(json?.delta24h)) setDayChange(Number(json.delta24h));
        if (typeof json?.source === 'string') setSourceLabel(String(json.source));
      } catch {
        pushToast('SOL delta refresh failed — retrying', 'warning');
      }
    };
    pull();
    const id = setInterval(pull, 30_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  const loadHistoricalFrame = useCallback(
    async (frame) => {
      if (!frame || frame.value === '24h') return;
      if (loadedFramesRef.current[frame.value]) return;
      if (inflightRef.current[frame.value]) return;
      if (!Number.isFinite(price)) return;

      inflightRef.current[frame.value] = true;

      try {
        const anchorSource = Number.isFinite(price) ? price : Number(lastPriceRef.current);
        const anchorParam = Number.isFinite(anchorSource) ? `&anchor=${anchorSource}` : '';
        const res = await fetch(`/api/sol/ohlc?days=${frame.days}${anchorParam}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();

        const series = Array.isArray(json?.data) ? json.data : [];
        const sorted = series
          .map((point) => ({
            ts: Number(point?.ts ?? point?.t ?? point?.date ?? point?.[0] ?? 0),
            value: Number(point?.value ?? point?.y ?? point?.[1] ?? point?.close ?? point?.price ?? NaN),
          }))
          .filter((point) => Number.isFinite(point.ts) && Number.isFinite(point.value))
          .sort((a, b) => a.ts - b.ts);

        let baseline = Number(json?.baseline);
        if (!Number.isFinite(baseline)) {
          baseline = sorted[0]?.value ?? null;
        }
        const latest = Number(json?.latest);
        const latestValue = Number.isFinite(latest) ? latest : sorted.at(-1)?.value ?? null;

        if (!Number.isFinite(baseline)) {
          throw new Error('Malformed historical payload');
        }

        setFrameData((prev) => ({
          ...prev,
          [frame.value]: {
            baseline,
            latest: Number.isFinite(latestValue) ? latestValue : null,
            source: json?.source ?? 'coingecko',
            fetchedAt: Date.now(),
            sampleCount: sorted.length,
          },
        }));
        loadedFramesRef.current[frame.value] = true;
      } catch {
        pushToast('SOL historical frame unavailable — using last price', 'warning');
        setFrameData((prev) => ({
          ...prev,
          [frame.value]: {
            baseline: null,
            latest: null,
            source: 'unavailable',
            fetchedAt: Date.now(),
            sampleCount: 0,
          },
        }));
        delete loadedFramesRef.current[frame.value];
      } finally {
        delete inflightRef.current[frame.value];
      }
    },
    [price],
  );

  useEffect(() => {
    if (!Number.isFinite(price)) return;
    FRAMES.forEach((frame) => {
      loadHistoricalFrame(frame);
    });
  }, [price, loadHistoricalFrame]);

  const snapshots = useMemo(() => {
    const out = {};
    const priceVal = Number(price);
    const hasPrice = Number.isFinite(priceVal);

    Object.entries(frameData).forEach(([frameKey, meta]) => {
      const baseline = Number(meta?.baseline);
      if (!Number.isFinite(baseline) || baseline === 0) return;
      const latestVal = hasPrice ? priceVal : Number(meta?.latest);
      if (!Number.isFinite(latestVal)) return;
      const { pct, diff } = deriveSnapshot(latestVal, baseline);
      out[frameKey] = {
        pct,
        diff,
        source: meta?.source ?? sourceLabel,
      };
    });

    const pct24 = Number.isFinite(dayChange)
      ? dayChange
      : Number.isFinite(delta24h)
      ? delta24h
      : Number.isFinite(delta?.pct)
      ? delta.pct
      : null;

    let diff24 = Number.isFinite(delta?.diff) ? delta.diff : null;
    if (hasPrice && !Number.isFinite(diff24) && Number.isFinite(pct24) && pct24 !== -100) {
      const baseline24 = priceVal / (1 + pct24 / 100);
      diff24 = priceVal - baseline24;
    }

    out['24h'] = {
      pct: Number.isFinite(pct24) ? pct24 : null,
      diff: Number.isFinite(diff24) ? diff24 : null,
      source: frameData['24h']?.source ?? sourceLabel,
    };

    return out;
  }, [price, frameData, sourceLabel, dayChange, delta24h, delta]);

  const activeSnapshot =
    snapshots[activeFrame] ??
    snapshots['24h'] ??
    {
      pct: Number.isFinite(dayChange)
        ? dayChange
        : Number.isFinite(delta24h)
        ? delta24h
        : Number.isFinite(delta?.pct)
        ? delta.pct
        : null,
      diff: Number.isFinite(delta?.diff) ? delta.diff : null,
      source: sourceLabel,
    };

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
  const priceText = formatPrice(price);
  const source = activeSnapshot.source || sourceLabel || 'coingecko';

  return (
    <div className='kpi-shell kpi-live lift'>
      <div className='kpi-live-header'>
        <span className='kpi-live-badge'>
          <span className='live-dot' aria-hidden='true' />
          <span>SOL · Live Spot</span>
        </span>
        <div className='kpi-live-controls'>
          <div className='tf-switch tf-switch--compact'>
            {FRAMES.map((frame) => (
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
