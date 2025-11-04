'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { pushToast } from '../components/Toast';

function normalizeSeries(data = []) {
  return data
    .map((point) => {
      const ts =
        Number(
          point?.ts ??
            point?.t ??
            point?.date ??
            point?.[0] ??
            point?.x ??
            Date.now(),
        ) || 0;
      const value = Number(
        point?.value ??
          point?.y ??
          point?.[1] ??
          point?.close ??
          point?.price,
      );
      return { ts, value };
    })
    .filter(
      (point) =>
        Number.isFinite(point.ts) && Number.isFinite(point.value),
    )
    .sort((a, b) => a.ts - b.ts);
}

export function createRangeContext({
  symbol = 'Asset',
  frames = [],
  useLiveHook,
  tickerEventName,
  spotEndpoint,
  ohlcEndpoint,
  defaultSource = 'coingecko',
  deltaToastMessage,
  frameToastMessage,
}) {
  const FrameContext = createContext(null);
  const normalizedFrames = frames.length
    ? frames
    : [{ value: '24h', label: '24h', days: 1 }];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const MAX_POINTS = 6000;
  const frameWindows = normalizedFrames.reduce((acc, frame) => {
    acc[frame.value] = Math.max(1, frame.days ?? 1) * DAY_MS;
    return acc;
  }, {});

  const trimSeriesToFrame = (series = [], frameKey) => {
    if (!Array.isArray(series) || !series.length) return [];
    const windowMs = frameWindows[frameKey] ?? DAY_MS;
    const latestTs = series.at(-1)?.ts ?? Date.now();
    const cutoff = latestTs - windowMs;
    if (!Number.isFinite(cutoff)) return series.slice();
    let startIndex = 0;
    while (startIndex < series.length && series[startIndex].ts < cutoff) {
      startIndex += 1;
    }
    const trimmed = series.slice(startIndex);
    if (trimmed.length > MAX_POINTS) {
      return trimmed.slice(trimmed.length - MAX_POINTS);
    }
    return trimmed;
  };

  function Provider({ children }) {
    const resolvedUseLive =
      typeof useLiveHook === 'function' ? useLiveHook : () => null;
    const live = resolvedUseLive();
    const price = Number.isFinite(live?.price) ? Number(live.price) : live?.price ?? null;
    const delta = live?.delta ?? null;
    const delta24h = live?.delta24h ?? null;
    const updatedAt = live?.updatedAt ?? null;

    const [activeFrame, setActiveFrame] = useState(
      normalizedFrames[0]?.value ?? '24h',
    );
    const [seriesMap, setSeriesMap] = useState({});
    const [frameMeta, setFrameMeta] = useState({});
    const [loading, setLoading] = useState({});
    const [errors, setErrors] = useState({});
    const [dayChange, setDayChange] = useState(null);
    const [sourceLabel, setSourceLabel] = useState(defaultSource);

    const priceRef = useRef(null);
    const loadedFramesRef = useRef({});
    const inflightRef = useRef({});

    useEffect(() => {
      if (Number.isFinite(price)) {
        priceRef.current = Number(price);
      }
    }, [price]);

    useEffect(() => {
      if (!tickerEventName || typeof window === 'undefined') return undefined;
      function handle(evt) {
        const detail = evt?.detail ?? {};
        if (Number.isFinite(detail?.delta24h)) {
          setDayChange(Number(detail.delta24h));
        }
        if (typeof detail?.source === 'string') {
          setSourceLabel(String(detail.source));
        }
      }
      window.addEventListener(tickerEventName, handle);
      return () => window.removeEventListener(tickerEventName, handle);
    }, []);

    useEffect(() => {
      let stop = false;
      const pull = async () => {
        if (!spotEndpoint) return;
        try {
          const res = await fetch(spotEndpoint, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          if (stop) return;
          if (Number.isFinite(json?.delta24h))
            setDayChange(Number(json.delta24h));
          if (typeof json?.source === 'string')
            setSourceLabel(String(json.source));
        } catch {
          pushToast(
            deltaToastMessage ??
              `${symbol} delta refresh failed — retrying`,
            'warning',
          );
        }
      };
      pull();
      const id = setInterval(pull, 30_000);
      return () => {
        stop = true;
        clearInterval(id);
      };
    }, []);

    const updateLivePoint = useCallback(
      (nextPrice) => {
        if (!Number.isFinite(nextPrice)) return;
        const now = Date.now();
        setSeriesMap((prev) => {
          let changed = false;
          const next = { ...prev };
          normalizedFrames.forEach(({ value }) => {
            const existing = next[value];
            if (Array.isArray(existing) && existing.length) {
              const clone = existing.slice();
              const last = clone.at(-1);
              if (!last || now - last.ts > 30_000) {
                clone.push({ ts: now, value: nextPrice });
              } else {
                clone[clone.length - 1] = { ts: now, value: nextPrice };
              }
              const trimmed = trimSeriesToFrame(clone, value);
              next[value] = trimmed;
              if (trimmed.length !== existing.length) {
                changed = true;
              } else {
                const prevLast = existing.at(-1);
                const nextLast = trimmed.at(-1);
                if (
                  prevLast?.value !== nextLast?.value ||
                  prevLast?.ts !== nextLast?.ts
                ) {
                  changed = true;
                }
              }
            } else {
              const seeded = [
                { ts: now - 60_000, value: nextPrice },
                { ts: now, value: nextPrice },
              ];
              next[value] = trimSeriesToFrame(seeded, value);
              changed = true;
            }
          });
          return changed ? next : prev;
        });
        setFrameMeta((prev) => {
          let changed = false;
          const next = { ...prev };
          normalizedFrames.forEach(({ value }) => {
            if (next[value]) {
              next[value] = { ...next[value], latest: nextPrice };
              changed = true;
            }
          });
          return changed ? next : prev;
        });
      },
      [],
    );

    useEffect(() => {
      if (Number.isFinite(price)) updateLivePoint(Number(price));
    }, [price, updateLivePoint]);

    const loadFrame = useCallback(
      async (frame) => {
        if (!frame) return;
        const key = frame.value;
        if (loadedFramesRef.current[key] || inflightRef.current[key]) return;

        inflightRef.current[key] = true;
        setLoading((prev) => ({ ...prev, [key]: true }));
        setErrors((prev) => ({ ...prev, [key]: null }));

        try {
          const anchor =
            Number.isFinite(priceRef.current) && priceRef.current > 0
              ? `&anchor=${priceRef.current}`
              : '';
          const response = await fetch(
            `${ohlcEndpoint}?days=${frame.days}${anchor}`,
            { cache: 'no-store' },
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const json = await response.json();

          const payloadSeries = Array.isArray(json?.data) ? json.data : [];
          const cooked = normalizeSeries(payloadSeries);
          const trimmed = trimSeriesToFrame(cooked, key);
          if (!trimmed.length) {
            throw new Error('Malformed historical payload');
          }

          setSeriesMap((prev) => ({ ...prev, [key]: trimmed }));
          setFrameMeta((prev) => ({
            ...prev,
            [key]: {
              baseline: trimmed[0]?.value ?? null,
              latest: Number.isFinite(priceRef.current)
                ? priceRef.current
                : Number(json?.latest ?? trimmed.at(-1)?.value ?? null),
              source: json?.source ?? defaultSource,
              fetchedAt: Date.now(),
              sampleCount: trimmed.length,
            },
          }));

          loadedFramesRef.current[key] = true;
        } catch (error) {
          console.warn(
            `[${symbol}RangeProvider] loadFrame failed`,
            error,
          );
          pushToast(
            frameToastMessage ??
              'Historical frame unavailable — using last price',
            'warning',
          );
          const fallbackSeries = Number.isFinite(priceRef.current)
            ? [
                {
                  ts: Date.now() - 60 * 60 * 1000,
                  value: Number(priceRef.current),
                },
                { ts: Date.now(), value: Number(priceRef.current) },
              ]
            : [];
          const trimmedFallback = trimSeriesToFrame(fallbackSeries, key);
          setSeriesMap((prev) => ({
            ...prev,
            [key]: trimmedFallback,
          }));
          setFrameMeta((prev) => ({
            ...prev,
            [key]: {
              baseline: trimmedFallback[0]?.value ?? null,
              latest: Number.isFinite(priceRef.current)
                ? Number(priceRef.current)
                : trimmedFallback.at(-1)?.value ?? null,
              source: 'unavailable',
              fetchedAt: Date.now(),
              sampleCount: trimmedFallback.length,
            },
          }));
          setErrors((prev) => ({
            ...prev,
            [key]: error?.message ?? 'Frame unavailable',
          }));
          delete loadedFramesRef.current[key];
        } finally {
          delete inflightRef.current[key];
          setLoading((prev) => ({ ...prev, [key]: false }));
        }
      },
      [],
    );

    useEffect(() => {
      normalizedFrames.forEach((frame) => {
        loadFrame(frame);
      });
    }, [loadFrame]);

    const reloadFrame = useCallback(
      async (value) => {
        const target = normalizedFrames.find(
          (frame) => frame.value === value,
        );
        if (!target) return;
        delete loadedFramesRef.current[value];
        await loadFrame(target);
      },
      [loadFrame],
    );

    const snapshots = useMemo(() => {
      const out = {};
      const hasPrice = Number.isFinite(priceRef.current);
      const priceVal = hasPrice ? Number(priceRef.current) : null;

      Object.entries(frameMeta).forEach(([key, meta]) => {
        if (key === normalizedFrames[0]?.value) return;
        const baseline = Number(meta?.baseline);
        if (!Number.isFinite(baseline) || baseline === 0) return;
        const latestVal =
          hasPrice && Number.isFinite(priceVal)
            ? priceVal
            : Number(meta?.latest);
        if (!Number.isFinite(latestVal)) return;
        const diff = latestVal - baseline;
        const pct = (diff / Math.abs(baseline)) * 100;
        out[key] = {
          pct,
          diff,
          source: meta?.source ?? sourceLabel,
        };
      });

      const primaryKey = normalizedFrames[0]?.value ?? '24h';

      const pctPrimary = Number.isFinite(dayChange)
        ? dayChange
        : Number.isFinite(delta24h)
        ? delta24h
        : Number.isFinite(delta?.pct)
        ? delta.pct
        : null;

      let diffPrimary = Number.isFinite(delta?.diff) ? delta.diff : null;
      if (
        hasPrice &&
        Number.isFinite(priceVal) &&
        !Number.isFinite(diffPrimary) &&
        Number.isFinite(pctPrimary) &&
        pctPrimary !== -100
      ) {
        const baselinePrimary = priceVal / (1 + pctPrimary / 100);
        diffPrimary = priceVal - baselinePrimary;
      }

      out[primaryKey] = {
        pct: Number.isFinite(pctPrimary) ? pctPrimary : null,
        diff: Number.isFinite(diffPrimary) ? diffPrimary : null,
        source: frameMeta[primaryKey]?.source ?? sourceLabel,
      };

      return out;
    }, [frameMeta, sourceLabel, dayChange, delta24h, delta]);

    const activeSnapshot = useMemo(() => {
      const fallbackKey = normalizedFrames[0]?.value ?? '24h';
      return (
        snapshots[activeFrame] ??
        snapshots[fallbackKey] ?? {
          pct: Number.isFinite(dayChange)
            ? dayChange
            : Number.isFinite(delta24h)
            ? delta24h
            : Number.isFinite(delta?.pct)
            ? delta.pct
            : null,
          diff: Number.isFinite(delta?.diff) ? delta.diff : null,
          source: sourceLabel,
        }
      );
    }, [snapshots, activeFrame, dayChange, delta24h, delta, sourceLabel]);

    const value = useMemo(
      () => ({
        frames: normalizedFrames,
        activeFrame,
        setActiveFrame,
        frameMeta,
        seriesMap,
        loading,
        errors,
        snapshots,
        activeSnapshot,
        sourceLabel,
        updatedAt,
        reloadFrame,
      }),
      [
        activeFrame,
        frameMeta,
        seriesMap,
        loading,
        errors,
        snapshots,
        activeSnapshot,
        sourceLabel,
        updatedAt,
        reloadFrame,
      ],
    );

    return (
      <FrameContext.Provider value={value}>
        {children}
      </FrameContext.Provider>
    );
  }

  function useRange() {
    return useContext(FrameContext);
  }

  return {
    Provider,
    useRange,
    frames: normalizedFrames,
  };
}
