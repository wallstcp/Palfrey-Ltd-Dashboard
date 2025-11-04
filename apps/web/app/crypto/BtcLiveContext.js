'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFeedController } from '../components/FeedStatusContext';
import { pushToast } from '../components/Toast';
import { isMockFeeds } from '../lib/env.js';

const POLL_INTERVAL_MS = 12_000;
const HISTORY_LIMIT = 240;

const Context = createContext(null);

function hhmmss(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function deriveTick(previous, current) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) {
    return { diff: null, pct: null, sign: 'flat' };
  }
  const diff = current - previous;
  const pct = previous === 0 ? 0 : (diff / Math.abs(previous)) * 100;
  const sign = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
  return { diff, pct, sign };
}

export function BtcLiveProvider({ children }) {
  const forceMock = Boolean(isMockFeeds);
  const { markLive, markOffline } = useFeedController();

  const [price, setPrice] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [series, setSeries] = useState([]);
  const [delta, setDelta] = useState({ sign: 'flat', pct: 0, diff: 0 });
  const [delta24h, setDelta24h] = useState(null);

  const lastPriceRef = useRef(null);
  const delta24hRef = useRef(null);
  const errorShownRef = useRef(false);

  useEffect(() => {
    let stopped = false;

    const poll = async () => {
      if (forceMock) {
        const now = new Date();
        const base = 68_000 + Math.sin(now.getTime() / 120_000) * 220;
        const current = Number(base.toFixed(2));
        const previous = lastPriceRef.current ?? current;
        lastPriceRef.current = current;
        const tick = deriveTick(previous, current);

        delta24hRef.current = 1.42;
        setDelta24h(1.42);
        setPrice(current);
        setUpdatedAt(hhmmss(now));
        setDelta({ ...tick, previous, current });
        setSeries((prev = []) => {
          const snapshot = [...prev, { date: hhmmss(now), value: current }];
          return snapshot.length > HISTORY_LIMIT ? snapshot.slice(snapshot.length - HISTORY_LIMIT) : snapshot;
        });
        markLive('btc-live', {
          value: current,
          delta: 1.42,
          source: 'mock feed',
          asOf: now.toISOString(),
        });
        return;
      }

      try {
        const response = await fetch('/api/btc', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (stopped) return;

        const value = Number(payload?.value ?? payload?.price);
        if (!Number.isFinite(value)) throw new Error('Invalid payload');

        const timestamp = payload?.ts ? new Date(payload.ts) : new Date();
        const previous = lastPriceRef.current ?? value;
        lastPriceRef.current = value;
        const tick = deriveTick(previous, value);

        const pct24 = Number(payload?.delta24h);
        if (Number.isFinite(pct24)) {
          delta24hRef.current = pct24;
          setDelta24h(pct24);
        } else if (pct24 === 0) {
          delta24hRef.current = 0;
          setDelta24h(0);
        }

        setPrice(value);
        setUpdatedAt(hhmmss(timestamp));
        setDelta({ ...tick, previous, current: value });
        setSeries((prev = []) => {
          const snapshot = [...prev, { date: hhmmss(timestamp), value }];
          return snapshot.length > HISTORY_LIMIT ? snapshot.slice(snapshot.length - HISTORY_LIMIT) : snapshot;
        });

        const stale = Boolean(payload?.stale);
        const source = payload?.source
          ? String(payload.source) + (stale ? ' · cache' : '')
          : stale
          ? 'cache'
          : 'coingecko';
        markLive('btc-live', {
          value,
          delta: delta24hRef.current,
          source,
          asOf: timestamp.toISOString(),
          stale,
        });

        if (errorShownRef.current) {
          pushToast('BTC price feed restored', 'success');
          errorShownRef.current = false;
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('btc:ticker24', {
              detail: {
                value,
                delta24h: delta24hRef.current,
                source,
                ts: timestamp.getTime(),
              },
            }),
          );
        }
      } catch (error) {
        if (stopped) return;
        markOffline('btc-live', { lastError: error?.message ?? 'Feed unavailable' });
        if (!errorShownRef.current) {
          pushToast('BTC price feed offline — retrying', 'error');
          errorShownRef.current = true;
        }
      }
    };

    poll();
    const id = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [forceMock, markLive, markOffline]);

  const value = useMemo(
    () => ({
      price,
      updatedAt,
      series,
      delta,
      delta24h,
    }),
    [price, updatedAt, series, delta, delta24h],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useBtcLive() {
  return useContext(Context);
}
