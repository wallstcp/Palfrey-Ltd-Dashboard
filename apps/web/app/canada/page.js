'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ActionBar from '../components/ActionBar';
import StatusTag from '../components/StatusTag';
import ContextHelp from '../components/ContextHelp';
import {
  useFeedController,
  useFeedStatusEntry,
} from '../components/FeedStatusContext';
import PolicyLiveKpi from '../liquidity/PolicyLiveKpi';
import CanadaTrendChart from './CanadaTrendChart';
import CanadaYieldCurveChart from './CanadaYieldCurveChart';

const DAY_MS = 86_400_000;
const MONTH_MS = 30 * DAY_MS;

function buildSeries({
  points = 30,
  stepMs = DAY_MS,
  startValue = 0,
  slope = 0,
  amplitude = 0,
  decimals = 2,
}) {
  const count = Math.max(1, points);
  const out = [];
  const startTs = Date.now() - (count - 1) * stepMs;
  for (let i = 0; i < count; i += 1) {
    const ts = startTs + i * stepMs;
    const wave = Math.sin(i / 3) * amplitude;
    const value = startValue + i * slope + wave;
    out.push({
      ts: new Date(ts).toISOString(),
      value: Number(value.toFixed(Math.max(0, decimals))),
    });
  }
  return out;
}

function buildMonthlySeries(opts) {
  return buildSeries({ stepMs: MONTH_MS, ...opts });
}

function buildDailySeries(opts) {
  return buildSeries({ stepMs: DAY_MS, ...opts });
}

function percentChange(previous, current) {
  const prev = Number(previous);
  const next = Number(current);
  if (!Number.isFinite(prev) || !Number.isFinite(next) || prev === 0) return null;
  return ((next - prev) / Math.abs(prev)) * 100;
}

function normalizeSeries(series) {
  if (!Array.isArray(series)) return [];
  return series
    .map((point) => {
      const rawTs = point?.ts ?? point?.date ?? point?.time ?? point?.timestamp;
      const value = Number(point?.value ?? point?.y ?? point?.v);
      const ts = new Date(rawTs ?? Date.now()).getTime();
      if (!Number.isFinite(ts) || !Number.isFinite(value)) return null;
      return { ts, value };
    })
    .filter(Boolean)
    .sort((a, b) => a.ts - b.ts);
}

function selectAnchor(series, cutoffTs) {
  if (!series.length) return null;
  for (let i = 0; i < series.length; i += 1) {
    if (series[i].ts >= cutoffTs) {
      return series[i];
    }
  }
  return series[0];
}

function buildFrameEntries({ series, frames }) {
  const normalized = normalizeSeries(series);
  if (!normalized.length) return { latest: null, frames: [] };

  const latest = normalized[normalized.length - 1];
  const mapped = frames
    .map((frame) => {
      const windowMs = Number(frame.ms);
      if (!Number.isFinite(windowMs) || windowMs <= 0) return null;
      const anchor = selectAnchor(normalized, latest.ts - windowMs);
      if (!anchor) return null;
      const deltaPct = percentChange(anchor.value, latest.value);
      const deltaMeta =
        deltaPct == null
          ? null
          : {
              pct: deltaPct,
              sign: deltaPct > 0 ? 'up' : deltaPct < 0 ? 'down' : 'flat',
            };
      return {
        value: frame.value,
        label: frame.label,
        metrics: {
          value: latest.value,
          delta: deltaMeta ?? undefined,
          chips: frame.chip ? [frame.chip] : frame.copy ? [frame.copy] : [],
        },
      };
    })
    .filter(Boolean);

  return { latest, frames: mapped };
}

function uniqueStrings(entries = []) {
  return Array.from(
    new Map(
      entries
        .filter((token) => typeof token === 'string' && token.trim())
        .map((value) => {
          const key = value.trim().toLowerCase();
          return [key, value.trim()];
        }),
    ).values(),
  );
}

function formatCadBillions(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '—');
  return `C$ ${num.toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}B`;
}

function formatFxSpot(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'string' && value.trim()) return value.trim();
    return '—';
  }
  return num.toLocaleString(undefined, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function formatYieldPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '—');
  return `${num.toFixed(2)}%`;
}

function formatAsOfLabel(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('en-CA', {
    month: 'short',
    day: '2-digit',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSourceLabel(source) {
  if (!source) return '';
  const parts = String(source)
    .split('+')
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => {
      switch (token.toLowerCase()) {
        case 'bank-of-canada':
          return 'Bank of Canada';
        case 'inverted':
          return 'Inverted';
        case 'custom-cad-usd-feed':
          return 'Custom feed';
        case 'cad-usd':
          return 'CAD/USD';
        case 'mock':
        case 'mock-feed':
          return 'Mock';
        case 'placeholder':
          return 'Placeholder';
        case 'stale-cache':
          return 'Stale cache';
        default:
          return token
            .replace(/[-_]/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
      }
    });
  return parts.join(' · ');
}

const yieldCurveMaturities = [
  { key: '3m', label: '3M', tenorYears: 0.25 },
  { key: '6m', label: '6M', tenorYears: 0.5 },
  { key: '1y', label: '1Y', tenorYears: 1 },
  { key: '2y', label: '2Y', tenorYears: 2 },
  { key: '5y', label: '5Y', tenorYears: 5 },
  { key: '10y', label: '10Y', tenorYears: 10 },
  { key: '30y', label: '30Y', tenorYears: 30 },
];

const baseYieldCurve = {
  '3m': 4.78,
  '6m': 4.7,
  '1y': 4.55,
  '2y': 4.26,
  '5y': 3.92,
  '10y': 3.68,
  '30y': 3.54,
};

function makeCurveSnapshot({ levelShift = 0, slope = 0, twist = 0 }) {
  const mid = (yieldCurveMaturities.length - 1) / 2;
  const denom = Math.max(1, yieldCurveMaturities.length - 1);
  return yieldCurveMaturities.map((node, index) => {
    const base = baseYieldCurve[node.key] ?? 3.5;
    const slopeAdjust = slope * (index - mid);
    const twistAdjust = twist * Math.sin((index / denom) * Math.PI);
    const value = Number((base + levelShift + slopeAdjust + twistAdjust).toFixed(2));
    return {
      key: node.key,
      label: node.label,
      years: node.tenorYears,
      value,
    };
  });
}

function buildYieldCurveCurves() {
  const configs = [
    {
      key: 'spot',
      label: 'Spot',
      description: 'Latest close',
      offsetDays: 0,
      levelShift: 0,
      slope: 0,
      twist: 0,
      compareTo: '1m',
    },
    {
      key: '1m',
      label: '1m ago',
      description: '30-day lookback',
      offsetDays: 30,
      levelShift: 0.08,
      slope: -0.05,
      twist: 0.03,
      compareTo: 'spot',
    },
    {
      key: '3m',
      label: '3m ago',
      description: 'Quarterly lookback',
      offsetDays: 90,
      levelShift: 0.18,
      slope: -0.09,
      twist: 0.05,
      compareTo: 'spot',
    },
    {
      key: '1y',
      label: '1y ago',
      description: 'Year-over-year',
      offsetDays: 365,
      levelShift: 0.35,
      slope: -0.14,
      twist: 0.06,
      compareTo: 'spot',
    },
  ];

  const now = Date.now();
  return {
    maturities: yieldCurveMaturities,
    curves: configs.map((cfg) => ({
      key: cfg.key,
      label: cfg.label,
      description: cfg.description,
      asOf: new Date(now - cfg.offsetDays * DAY_MS).toISOString(),
      points: makeCurveSnapshot(cfg),
      compareTo: cfg.compareTo,
    })),
  };
}

function buildKpiConfig({
  series,
  frames,
  label,
  descriptor,
  status = 'mock',
  baseChips = [],
  source,
  updatedLabel,
  defaultFrame,
  valueFormatter,
  spark,
  sparkColor,
}) {
  const { latest, frames: entries } = buildFrameEntries({ series, frames });

  const enrichedFrames = entries.map((entry) => {
    const combined = uniqueStrings([...baseChips, ...(entry.metrics?.chips ?? [])]);
    return {
      value: entry.value,
      label: entry.label,
      metrics: {
        value: entry.metrics?.value ?? latest.value,
        delta: entry.metrics?.delta,
        chips: combined,
        source,
        updatedLabel,
      },
    };
  });

  const activeFrameKey =
    defaultFrame && enrichedFrames.some((frame) => frame.value === defaultFrame)
      ? defaultFrame
      : enrichedFrames[0]?.value;
  const activeFrame = enrichedFrames.find((frame) => frame.value === activeFrameKey);

  return {
    label,
    descriptor,
    status,
    value: latest?.value ?? null,
    delta: activeFrame?.metrics?.delta ?? enrichedFrames[0]?.metrics?.delta,
    chips: uniqueStrings(baseChips),
    source,
    updatedLabel,
    timeframes: enrichedFrames.length ? enrichedFrames : undefined,
    defaultTimeframe: enrichedFrames.length ? activeFrameKey : undefined,
    valueFormatter,
    spark,
    sparkColor,
  };
}

const balanceSheetRanges = [
  { k: '6m', label: '6m', ms: 182 * DAY_MS, copy: '6-month window' },
  { k: '1y', label: '1y', ms: 365 * DAY_MS, copy: '12-month view' },
  { k: '2y', label: '2y', ms: 2 * 365 * DAY_MS, copy: '24-month view' },
];

const balanceSheetTrend = { default: 6, '6m': 4, '1y': 6, '2y': 10 };
const balanceSheetValueFormat = { prefix: 'C$ ', suffix: 'B', decimals: 1 };

const cadUsdRanges = [
  { k: '1m', label: '1m', ms: 30 * DAY_MS, copy: '30-day view' },
  { k: '3m', label: '3m', ms: 90 * DAY_MS, copy: '90-day window' },
  { k: '6m', label: '6m', ms: 180 * DAY_MS, copy: '180-day trend' },
];

const cadUsdTrend = { default: 18, '1m': 12, '3m': 18, '6m': 26 };
const cadUsdValueFormat = { decimals: 4 };

const percentChangeFormat = { decimals: 2 };

export const dynamic = 'force-dynamic';

export default function CanadaPage() {
  const { refreshToken } = useFeedController();
  const {
    markLive: markBalanceSheetLive,
    markOffline: markBalanceSheetOffline,
  } = useFeedStatusEntry('boc-balance-sheet');
  const {
    markLive: markCanada10yLive,
    markOffline: markCanada10yOffline,
  } = useFeedStatusEntry('canada-10y');
  const { markLive: markCadUsdLive, markOffline: markCadUsdOffline } =
    useFeedStatusEntry('cad-usd');

  const [balanceSheetSeries, setBalanceSheetSeries] = useState([]);
  const [balanceSheetLatest, setBalanceSheetLatest] = useState(null);
  const [balanceSheetMeta, setBalanceSheetMeta] = useState(null);
  const [balanceSheetSpark, setBalanceSheetSpark] = useState([]);
  const [balanceSheetLoading, setBalanceSheetLoading] = useState(false);
  const [balanceSheetError, setBalanceSheetError] = useState(null);
  const balanceSheetControllerRef = useRef(null);

  const [canada10ySeries, setCanada10ySeries] = useState([]);
  const [canada10yLatest, setCanada10yLatest] = useState(null);
  const [canada10yMeta, setCanada10yMeta] = useState(null);
  const [canada10ySpark, setCanada10ySpark] = useState([]);
  const [canada10yLoading, setCanada10yLoading] = useState(false);
  const [canada10yError, setCanada10yError] = useState(null);
  const canada10yControllerRef = useRef(null);

  const [cadUsdSeries, setCadUsdSeries] = useState([]);
  const [cadUsdLatest, setCadUsdLatest] = useState(null);
  const [cadUsdMeta, setCadUsdMeta] = useState(null);
  const [cadUsdSpark, setCadUsdSpark] = useState([]);
  const [cadUsdLoading, setCadUsdLoading] = useState(false);
  const [cadUsdError, setCadUsdError] = useState(null);
  const cadUsdControllerRef = useRef(null);

  const asOfLabel = useMemo(
    () =>
      new Date().toLocaleString('en-US', {
        hour12: false,
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [],
  );

  const loadBalanceSheet = useCallback(async () => {
    if (balanceSheetControllerRef.current) {
      balanceSheetControllerRef.current.abort();
    }
    const controller = new AbortController();
    balanceSheetControllerRef.current = controller;
    setBalanceSheetLoading(true);
    setBalanceSheetError(null);
    try {
      const response = await fetch('/api/boc/balance-sheet', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error || `HTTP ${response.status}`);
      }
      const series = Array.isArray(json?.series) ? json.series : [];
      setBalanceSheetSeries(series);
      setBalanceSheetLatest(json?.latest ?? null);
      setBalanceSheetSpark(Array.isArray(json?.spark) ? json.spark : []);

      const stale =
        Boolean(json?.stale) ||
        Boolean(json?.meta?.stale) ||
        response.statusText === 'stale-cache';
      const meta = {
        ...(json?.meta ?? {}),
        source: json?.meta?.source ?? json?.source ?? 'boc-balance-sheet',
        placeholder: Boolean(json?.meta?.placeholder),
        stale,
      };
      setBalanceSheetMeta(meta);

      const latestValue = Number(json?.latest?.value);
      markBalanceSheetLive({
        value: Number.isFinite(latestValue) ? latestValue : null,
        source: meta.source,
        stale: meta.placeholder || stale,
        updatedAt: json?.latest?.as_of ?? new Date().toISOString(),
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setBalanceSheetError(message);
      markBalanceSheetOffline({ lastError: message });
    } finally {
      if (balanceSheetControllerRef.current === controller) {
        balanceSheetControllerRef.current = null;
        setBalanceSheetLoading(false);
      }
    }
  }, [markBalanceSheetLive, markBalanceSheetOffline]);

  const loadCanada10y = useCallback(async () => {
    if (canada10yControllerRef.current) {
      canada10yControllerRef.current.abort();
    }
    const controller = new AbortController();
    canada10yControllerRef.current = controller;
    setCanada10yLoading(true);
    setCanada10yError(null);
    try {
      const response = await fetch('/api/canada-10y', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error || `HTTP ${response.status}`);
      }
      const series = Array.isArray(json?.series) ? json.series : [];
      setCanada10ySeries(series);
      setCanada10yLatest(json?.latest ?? null);
      setCanada10ySpark(Array.isArray(json?.spark) ? json.spark : []);

      const stale =
        Boolean(json?.stale) ||
        Boolean(json?.meta?.stale) ||
        response.statusText === 'stale-cache';
      const meta = {
        ...(json?.meta ?? {}),
        source: json?.meta?.source ?? json?.source ?? 'canada-10y',
        placeholder: Boolean(json?.meta?.placeholder),
        stale,
      };
      setCanada10yMeta(meta);

      const latestValue = Number(json?.latest?.value);
      markCanada10yLive({
        value: Number.isFinite(latestValue) ? latestValue : null,
        source: meta.source,
        stale: meta.placeholder || stale,
        updatedAt: json?.latest?.as_of ?? new Date().toISOString(),
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setCanada10yError(message);
      markCanada10yOffline({ lastError: message });
    } finally {
      if (canada10yControllerRef.current === controller) {
        canada10yControllerRef.current = null;
        setCanada10yLoading(false);
      }
    }
  }, [markCanada10yLive, markCanada10yOffline]);

  const loadCadUsd = useCallback(async () => {
    if (cadUsdControllerRef.current) {
      cadUsdControllerRef.current.abort();
    }
    const controller = new AbortController();
    cadUsdControllerRef.current = controller;
    setCadUsdLoading(true);
    setCadUsdError(null);
    try {
      const response = await fetch('/api/cad-usd', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error || `HTTP ${response.status}`);
      }
      const series = Array.isArray(json?.series) ? json.series : [];
      setCadUsdSeries(series);
      setCadUsdLatest(json?.latest ?? null);
      setCadUsdSpark(Array.isArray(json?.spark) ? json.spark : []);

      const stale =
        Boolean(json?.stale) ||
        Boolean(json?.meta?.stale) ||
        response.statusText === 'stale-cache';
      const meta = {
        ...(json?.meta ?? {}),
        source: json?.meta?.source ?? json?.source ?? 'cad-usd',
        placeholder: Boolean(json?.meta?.placeholder),
        stale,
      };
      setCadUsdMeta(meta);

      markCadUsdLive({
        value: Number.isFinite(json?.latest?.value) ? Number(json.latest.value) : null,
        source: meta.source,
        stale: meta.placeholder || stale,
        updatedAt: json?.latest?.as_of ?? new Date().toISOString(),
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setCadUsdError(message);
      markCadUsdOffline({ lastError: message });
    } finally {
      if (cadUsdControllerRef.current === controller) {
        cadUsdControllerRef.current = null;
        setCadUsdLoading(false);
      }
    }
  }, [markCadUsdLive, markCadUsdOffline]);

  useEffect(() => {
    loadBalanceSheet();
    return () => {
      if (balanceSheetControllerRef.current) {
        balanceSheetControllerRef.current.abort();
        balanceSheetControllerRef.current = null;
      }
    };
  }, [loadBalanceSheet]);

  useEffect(() => {
    loadCanada10y();
    return () => {
      if (canada10yControllerRef.current) {
        canada10yControllerRef.current.abort();
        canada10yControllerRef.current = null;
      }
    };
  }, [loadCanada10y]);

  useEffect(() => {
    loadCadUsd();
    return () => {
      if (cadUsdControllerRef.current) {
        cadUsdControllerRef.current.abort();
        cadUsdControllerRef.current = null;
      }
    };
  }, [loadCadUsd]);

  useEffect(() => {
    if (refreshToken === 0) return;
    loadBalanceSheet();
    loadCanada10y();
    loadCadUsd();
  }, [refreshToken, loadBalanceSheet, loadCanada10y, loadCadUsd]);

  const fallbackBalanceSheetSeries = useMemo(
    () =>
      buildMonthlySeries({
        points: 24,
        startValue: 980,
        slope: 8,
        amplitude: 12,
        decimals: 1,
      }),
    [],
  );

  const balanceSheetSeriesForConfig = useMemo(
    () => (Array.isArray(balanceSheetSeries) ? balanceSheetSeries : []),
    [balanceSheetSeries],
  );

  const balanceSheetSeriesForChart = useMemo(
    () =>
      balanceSheetSeriesForConfig.length
        ? balanceSheetSeriesForConfig
        : fallbackBalanceSheetSeries,
    [balanceSheetSeriesForConfig, fallbackBalanceSheetSeries],
  );

  const balanceSheetSparkPoints = useMemo(() => {
    if (Array.isArray(balanceSheetSpark) && balanceSheetSpark.length >= 2) return balanceSheetSpark;
    return balanceSheetSeriesForChart
      .slice(-48)
      .map((point) => {
        const value = Number(point?.value);
        if (!Number.isFinite(value)) return null;
        const rawTs = point?.ts ?? point?.date ?? null;
        const ts =
          Number.isFinite(rawTs) && typeof rawTs === 'number'
            ? rawTs
            : Date.parse(typeof rawTs === 'string' ? rawTs : '');
        if (!Number.isFinite(ts)) return null;
        return { ts, value };
      })
      .filter(Boolean);
  }, [balanceSheetSpark, balanceSheetSeriesForChart]);

  const balanceSheetSourceLabel = useMemo(
    () => formatSourceLabel(balanceSheetMeta?.source),
    [balanceSheetMeta?.source],
  );

  const balanceSheetStatus = useMemo(() => {
    if (balanceSheetError) return 'offline';
    if (balanceSheetLoading && !balanceSheetSeriesForConfig.length) return 'pending';
    if (balanceSheetMeta?.placeholder) return 'mock';
    if (balanceSheetMeta?.stale) return 'stale';
    return 'live';
  }, [
    balanceSheetError,
    balanceSheetLoading,
    balanceSheetSeriesForConfig.length,
    balanceSheetMeta,
  ]);

  const balanceSheetUpdatedLabel = useMemo(() => {
    if (balanceSheetError) return 'Offline';
    const reference =
      balanceSheetLatest?.as_of ??
      balanceSheetMeta?.window?.end ??
      balanceSheetMeta?.window?.stop ??
      null;
    const formatted = formatAsOfLabel(reference);
    if (formatted) return `As of ${formatted}`;
    if (balanceSheetLoading && !balanceSheetSeriesForConfig.length) return 'Refreshing…';
    if (balanceSheetMeta?.placeholder) return 'Placeholder feed';
    return balanceSheetLoading ? 'Refreshing…' : 'Awaiting feed';
  }, [
    balanceSheetError,
    balanceSheetLoading,
    balanceSheetSeriesForConfig.length,
    balanceSheetLatest,
    balanceSheetMeta,
  ]);

  const balanceSheetBaseChips = useMemo(() => {
    const chips = ['BoC Assets'];
    if (balanceSheetSourceLabel) chips.push(`Source: ${balanceSheetSourceLabel}`);
    if (balanceSheetMeta?.placeholder) chips.push('Placeholder feed');
    if (balanceSheetMeta?.stale) chips.push('Stale cache');
    if (balanceSheetError) chips.push('Offline');
    return uniqueStrings(chips);
  }, [balanceSheetSourceLabel, balanceSheetMeta, balanceSheetError]);

  const balanceSheetChartStatusLabel = useMemo(() => {
    const labelBase = balanceSheetSourceLabel || 'BoC balance sheet';
    if (balanceSheetError) return `Offline · ${balanceSheetError}`;
    if (balanceSheetMeta?.placeholder) return `Placeholder feed · ${labelBase}`;
    if (balanceSheetMeta?.stale) return `Stale cache · ${labelBase}`;
    if (balanceSheetLoading && !balanceSheetSeriesForConfig.length)
      return 'Loading BoC balance sheet feed…';
    return `Live feed · ${labelBase}`;
  }, [
    balanceSheetError,
    balanceSheetMeta,
    balanceSheetLoading,
    balanceSheetSeriesForConfig.length,
    balanceSheetSourceLabel,
  ]);

  const balanceSheetSubtitle = useMemo(() => {
    if (balanceSheetMeta?.placeholder) return 'C$ bn assets · placeholder feed';
    if (balanceSheetMeta?.stale) return 'C$ bn assets · stale cache';
    if (balanceSheetStatus === 'offline') return 'C$ bn assets · offline';
    if (balanceSheetStatus === 'pending') return 'C$ bn assets · loading';
    return 'C$ bn assets · live feed';
  }, [balanceSheetMeta, balanceSheetStatus]);

  const balanceSheetChartTone = useMemo(() => {
    if (balanceSheetStatus === 'live') return 'live';
    if (balanceSheetStatus === 'stale') return 'stale';
    return 'mock';
  }, [balanceSheetStatus]);

  const fallbackFxSeries = useMemo(
    () =>
      buildDailySeries({
        points: 180,
        startValue: 0.74,
        slope: -0.00015,
        amplitude: 0.005,
        decimals: 4,
      }),
    [],
  );

  const cadUsdSeriesForConfig = useMemo(
    () => (Array.isArray(cadUsdSeries) ? cadUsdSeries : []),
    [cadUsdSeries],
  );

  const cadUsdSeriesForChart = useMemo(
    () => (cadUsdSeries.length ? cadUsdSeries : fallbackFxSeries),
    [cadUsdSeries, fallbackFxSeries],
  );

  const cadUsdSparkPoints = useMemo(() => {
    if (Array.isArray(cadUsdSpark) && cadUsdSpark.length >= 2) return cadUsdSpark;
    return cadUsdSeriesForChart
      .slice(-60)
      .map((point) => {
        const value = Number(point?.value);
        if (!Number.isFinite(value)) return null;
        const rawTs = point?.ts ?? point?.date ?? point?.time ?? null;
        const ts =
          Number.isFinite(rawTs) && typeof rawTs === 'number'
            ? rawTs
            : Date.parse(typeof rawTs === 'string' ? rawTs : '');
        if (!Number.isFinite(ts)) return null;
        return { ts, value };
      })
      .filter(Boolean);
  }, [cadUsdSpark, cadUsdSeriesForChart]);

  const cadUsdSourceLabel = useMemo(
    () => formatSourceLabel(cadUsdMeta?.source),
    [cadUsdMeta?.source],
  );

  const cadUsdStatus = useMemo(() => {
    if (cadUsdError) return 'offline';
    if (cadUsdLoading && !cadUsdSeriesForConfig.length) return 'pending';
    if (cadUsdMeta?.placeholder) return 'mock';
    if (cadUsdMeta?.stale) return 'stale';
    return 'live';
  }, [cadUsdError, cadUsdLoading, cadUsdSeriesForConfig.length, cadUsdMeta]);

  const cadUsdUpdatedLabel = useMemo(() => {
    if (cadUsdError) return 'Offline';
    const reference =
      cadUsdLatest?.as_of ??
      cadUsdMeta?.window?.end ??
      cadUsdMeta?.window?.stop ??
      null;
    const formatted = formatAsOfLabel(reference);
    if (formatted) return `As of ${formatted}`;
    if (cadUsdLoading && !cadUsdSeriesForConfig.length) return 'Refreshing…';
    if (cadUsdMeta?.placeholder) return 'Placeholder feed';
    return cadUsdLoading ? 'Refreshing…' : 'Awaiting feed';
  }, [cadUsdError, cadUsdLoading, cadUsdSeriesForConfig.length, cadUsdLatest, cadUsdMeta]);

  const cadUsdBaseChips = useMemo(() => {
    const chips = ['Spot FX'];
    if (cadUsdSourceLabel) chips.push(`Source: ${cadUsdSourceLabel}`);
    if (cadUsdMeta?.placeholder) chips.push('Placeholder feed');
    if (cadUsdMeta?.stale) chips.push('Stale cache');
    if (cadUsdError) chips.push('Offline');
    return uniqueStrings(chips);
  }, [cadUsdSourceLabel, cadUsdMeta, cadUsdError]);

  const cadUsdChartStatusLabel = useMemo(() => {
    const labelBase = cadUsdSourceLabel || 'CAD/USD spot';
    if (cadUsdError) return `Offline · ${cadUsdError}`;
    if (cadUsdMeta?.placeholder) return `Placeholder feed · ${labelBase}`;
    if (cadUsdMeta?.stale) return `Stale cache · ${labelBase}`;
    if (cadUsdLoading && !cadUsdSeriesForConfig.length) return 'Loading CAD/USD feed…';
    return `Live feed · ${labelBase}`;
  }, [
    cadUsdError,
    cadUsdMeta,
    cadUsdLoading,
    cadUsdSeriesForConfig.length,
    cadUsdSourceLabel,
  ]);

  const cadUsdSubtitle = useMemo(() => {
    if (cadUsdMeta?.placeholder) return 'FX spot · placeholder feed';
    if (cadUsdMeta?.stale) return 'FX spot · stale cache';
    if (cadUsdStatus === 'offline') return 'FX spot · offline';
    if (cadUsdStatus === 'pending') return 'FX spot · loading';
    return 'FX spot · live feed';
  }, [cadUsdMeta, cadUsdStatus]);

  const cadUsdChartTone = useMemo(() => {
    if (cadUsdStatus === 'live') return 'live';
    if (cadUsdStatus === 'stale') return 'stale';
    return 'mock';
  }, [cadUsdStatus]);

  const fallbackCanada10ySeries = useMemo(
    () =>
      buildDailySeries({
        points: 240,
        startValue: 3.3,
        slope: 0.002,
        amplitude: 0.08,
        decimals: 2,
      }),
    [],
  );

  const canada10ySeriesForConfig = useMemo(
    () => (Array.isArray(canada10ySeries) ? canada10ySeries : []),
    [canada10ySeries],
  );

  const canada10ySeriesForSpark = useMemo(
    () =>
      canada10ySeriesForConfig.length
        ? canada10ySeriesForConfig
        : fallbackCanada10ySeries,
    [canada10ySeriesForConfig, fallbackCanada10ySeries],
  );

  const canada10ySparkPoints = useMemo(() => {
    if (Array.isArray(canada10ySpark) && canada10ySpark.length >= 2) return canada10ySpark;
    return canada10ySeriesForSpark
      .slice(-90)
      .map((point) => {
        const value = Number(point?.value);
        if (!Number.isFinite(value)) return null;
        const rawTs = point?.ts ?? point?.date ?? null;
        const ts =
          Number.isFinite(rawTs) && typeof rawTs === 'number'
            ? rawTs
            : Date.parse(typeof rawTs === 'string' ? rawTs : '');
        if (!Number.isFinite(ts)) return null;
        return { ts, value };
      })
      .filter(Boolean);
  }, [canada10ySpark, canada10ySeriesForSpark]);

  const canada10ySourceLabel = useMemo(
    () => formatSourceLabel(canada10yMeta?.source),
    [canada10yMeta?.source],
  );

  const canada10yStatus = useMemo(() => {
    if (canada10yError) return 'offline';
    if (canada10yLoading && !canada10ySeriesForConfig.length) return 'pending';
    if (canada10yMeta?.placeholder) return 'mock';
    if (canada10yMeta?.stale) return 'stale';
    return 'live';
  }, [
    canada10yError,
    canada10yLoading,
    canada10ySeriesForConfig.length,
    canada10yMeta,
  ]);

  const canada10yUpdatedLabel = useMemo(() => {
    if (canada10yError) return 'Offline';
    const reference =
      canada10yLatest?.as_of ??
      canada10yMeta?.window?.end ??
      canada10yMeta?.window?.stop ??
      null;
    const formatted = formatAsOfLabel(reference);
    if (formatted) return `As of ${formatted}`;
    if (canada10yLoading && !canada10ySeriesForConfig.length) return 'Refreshing…';
    if (canada10yMeta?.placeholder) return 'Placeholder feed';
    return canada10yLoading ? 'Refreshing…' : 'Awaiting feed';
  }, [
    canada10yError,
    canada10yLoading,
    canada10ySeriesForConfig.length,
    canada10yLatest,
    canada10yMeta,
  ]);

  const canada10yBaseChips = useMemo(() => {
    const chips = ['10Y Govt Yield'];
    if (canada10ySourceLabel) chips.push(`Source: ${canada10ySourceLabel}`);
    if (canada10yMeta?.placeholder) chips.push('Placeholder feed');
    if (canada10yMeta?.stale) chips.push('Stale cache');
    if (canada10yError) chips.push('Offline');
    return uniqueStrings(chips);
  }, [canada10ySourceLabel, canada10yMeta, canada10yError]);

  const yieldCurveConfig = useMemo(() => buildYieldCurveCurves(), []);

  const balanceSheetKpi = useMemo(
    () =>
      buildKpiConfig({
        series: balanceSheetSeriesForConfig,
        frames: [
          { value: '3m', label: '3m', ms: 90 * DAY_MS, chip: '3m window' },
          { value: '6m', label: '6m', ms: 182 * DAY_MS, chip: '6m window' },
          { value: '1y', label: '1y', ms: 365 * DAY_MS, chip: '12m window' },
        ],
        label: 'BoC Balance Sheet',
        descriptor: 'Assets (C$ bn)',
        status: balanceSheetStatus,
        baseChips: balanceSheetBaseChips,
        source: balanceSheetSourceLabel || 'BoC balance sheet',
        updatedLabel: balanceSheetUpdatedLabel,
        defaultFrame: '3m',
        valueFormatter: formatCadBillions,
        spark: balanceSheetSparkPoints,
        sparkColor: '#38bdf8',
      }),
    [
      balanceSheetSeriesForConfig,
      balanceSheetStatus,
      balanceSheetBaseChips,
      balanceSheetSourceLabel,
      balanceSheetUpdatedLabel,
      balanceSheetSparkPoints,
    ],
  );

  const cadUsdKpi = useMemo(
    () =>
      buildKpiConfig({
        series: cadUsdSeriesForConfig,
        frames: [
          { value: '24h', label: '24h', ms: DAY_MS, chip: '24h range' },
          { value: '7d', label: '7d', ms: 7 * DAY_MS, chip: '7d range' },
          { value: '30d', label: '30d', ms: 30 * DAY_MS, chip: '30d range' },
        ],
        label: 'CAD / USD',
        descriptor: 'FX Spot',
        status: cadUsdStatus,
        baseChips: cadUsdBaseChips,
        source: cadUsdSourceLabel || 'CAD/USD spot',
        updatedLabel: cadUsdUpdatedLabel,
        defaultFrame: '24h',
        valueFormatter: formatFxSpot,
        spark: cadUsdSparkPoints,
        sparkColor: '#facc15',
      }),
    [
      cadUsdSeriesForConfig,
      cadUsdStatus,
      cadUsdBaseChips,
      cadUsdSourceLabel,
      cadUsdUpdatedLabel,
      cadUsdSparkPoints,
    ],
  );

  const canadaYieldKpi = useMemo(
    () =>
      buildKpiConfig({
        series: canada10ySeriesForConfig,
        frames: [
          { value: '1m', label: '1m', ms: 30 * DAY_MS, chip: '1m range' },
          { value: '3m', label: '3m', ms: 90 * DAY_MS, chip: '3m range' },
          { value: '1y', label: '1y', ms: 365 * DAY_MS, chip: '12m range' },
        ],
        label: 'Canada 10Y Yield',
        descriptor: 'Govt benchmark',
        status: canada10yStatus,
        baseChips: canada10yBaseChips,
        source: canada10ySourceLabel || 'Canada 10Y yield',
        updatedLabel: canada10yUpdatedLabel,
        defaultFrame: '1m',
        valueFormatter: formatYieldPercent,
        spark: canada10ySparkPoints,
        sparkColor: '#f97316',
      }),
    [
      canada10ySeriesForConfig,
      canada10yStatus,
      canada10yBaseChips,
      canada10ySourceLabel,
      canada10yUpdatedLabel,
      canada10ySparkPoints,
    ],
  );

  return (
    <div className='p-6 grid gap-6 terminal-grid'>
      <div className='flex flex-col gap-4 terminal-panel'>
        <div className='flex flex-wrap items-center justify-between gap-4'>
          <div className='terminal-heading'>
            <span className='cursor-dot' aria-hidden='true' />
            <h1 className='text-2xl font-semibold tracking-tight text-white'>Canada Metrics</h1>
            <ContextHelp title='Canada dashboard notes'>
              <p>
                Placeholder BoC balance sheet, FX, and rates visuals. Replace with live adapters to
                push real macro data. Timeframe chips let you inspect the mocked horizons.
              </p>
            </ContextHelp>
          </div>
          <div className='flex items-center gap-3'>
            <ActionBar />
          </div>
        </div>
        <div className='status-strip'>
          <StatusTag label='Connected' />
          <StatusTag label='Feed: Canada Macro' />
          <StatusTag label={`As of ${asOfLabel}`} muted />
        </div>
      </div>

      <div className='terminal-panel'>
        <div className='kpi-row'>
          {balanceSheetKpi && <PolicyLiveKpi key='boc-balance-sheet' {...balanceSheetKpi} />}
          {cadUsdKpi && <PolicyLiveKpi key='cad-usd' {...cadUsdKpi} />}
          {canadaYieldKpi && <PolicyLiveKpi key='canada-10y' {...canadaYieldKpi} />}
        </div>
      </div>

      <div className='terminal-panel'>
        <div className='grid gap-6 md:grid-cols-2 xl:grid-cols-3'>
          <CanadaTrendChart
            title='BoC Balance Sheet'
            subtitle={balanceSheetSubtitle}
            data={balanceSheetSeriesForChart}
            ranges={balanceSheetRanges}
            defaultRange='1y'
            valueFormat={balanceSheetValueFormat}
            percentFormat={percentChangeFormat}
            tooltipAccent='#38bdf8'
            trendWindows={balanceSheetTrend}
            statusLabel={balanceSheetChartStatusLabel}
            statusTone={balanceSheetChartTone}
            footer={
              balanceSheetSourceLabel
                ? `Source: ${balanceSheetSourceLabel}`
                : 'Source: BoC balance sheet feed'
            }
          />
          <CanadaTrendChart
            title='CAD / USD'
            subtitle={cadUsdSubtitle}
            data={cadUsdSeriesForChart}
            ranges={cadUsdRanges}
            defaultRange='3m'
            valueFormat={cadUsdValueFormat}
            percentFormat={percentChangeFormat}
            tooltipAccent='#facc15'
            trendWindows={cadUsdTrend}
            statusLabel={cadUsdChartStatusLabel}
            statusTone={cadUsdChartTone}
            footer={
              cadUsdSourceLabel
                ? `Source: ${cadUsdSourceLabel}`
                : 'Source: CAD/USD feed'
            }
          />
          <CanadaYieldCurveChart
            title='Canada Yield Curve'
            subtitle='Government benchmark curve · placeholder snapshot'
            maturities={yieldCurveConfig.maturities}
            curves={yieldCurveConfig.curves}
            defaultCurve='spot'
            statusLabel='Mock feed · Canada yield curve'
            statusTone='mock'
            footer='Source: Placeholder rates — replace with live curve data'
          />
        </div>
      </div>

      <div className='terminal-footer'>
        <span>Ottawa node · v0.3-alpha</span>
        <span>Latency &lt; 150ms</span>
        <span>ENV: staging</span>
      </div>
    </div>
  );
}
