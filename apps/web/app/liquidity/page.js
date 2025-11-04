'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ActionBar from '../components/ActionBar';
import StatusTag from '../components/StatusTag';
import LiveIndicator from '../components/LiveIndicator';
import ContextHelp from '../components/ContextHelp';
import {
  useFeedController,
  useFeedStatus,
  useFeedStatusEntry,
} from '../components/FeedStatusContext';
import GlobalLiquidityKpi from './GlobalLiquidityKpi';
import GlobalM2Chart from './GlobalM2Chart';
import UsPolicyKpi from './UsPolicyKpi';
import CaPolicyKpi from './CaPolicyKpi';

export const dynamic = 'force-dynamic';

export default function LiquidityPage() {
  const { autoMode, refreshing, lastManualRefresh, refreshToken } = useFeedController();
  const liquidityCompositeStatus = useFeedStatus('liquidity-composite');
  const globalM2Status = useFeedStatus('global-m2');
  const fedStatus = useFeedStatus('fed-policy');
  const bocStatus = useFeedStatus('boc-policy');

  const { markLive: markCompositeLive, markOffline: markCompositeOffline } =
    useFeedStatusEntry('liquidity-composite');
  const { markLive: markM2Live, markOffline: markM2Offline } = useFeedStatusEntry('global-m2');

  const [compositeSeries, setCompositeSeries] = useState([]);
  const [compositeLatest, setCompositeLatest] = useState(null);
  const [compositeMeta, setCompositeMeta] = useState(null);
  const [compositeLoading, setCompositeLoading] = useState(false);
  const [compositeError, setCompositeError] = useState(null);
  const compositeControllerRef = useRef(null);

  const [m2Series, setM2Series] = useState([]);
  const [m2Meta, setM2Meta] = useState(null);
  const [m2Loading, setM2Loading] = useState(false);
  const [m2Error, setM2Error] = useState(null);
  const m2ControllerRef = useRef(null);

  const loadLiquidityComposite = useCallback(async () => {
    if (compositeControllerRef.current) {
      compositeControllerRef.current.abort();
    }
    const controller = new AbortController();
    compositeControllerRef.current = controller;
    setCompositeLoading(true);
    setCompositeError(null);
    try {
      const response = await fetch('/api/liquidity/composite', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error || `HTTP ${response.status}`);
      }

      const series = Array.isArray(json?.series)
        ? json.series
            .map((point) => ({
              ...point,
              level: Number(point?.level),
              levelRaw: Number(point?.levelRaw),
            }))
            .filter((point) => Number.isFinite(point.level))
        : [];

      const latestRaw =
        (json?.latest && typeof json.latest === 'object' ? json.latest : null) ??
        series.at(-1) ??
        null;

      const latest =
        latestRaw && typeof latestRaw === 'object'
          ? {
              ...latestRaw,
              level: Number(latestRaw.level),
              levelRaw: Number(latestRaw.levelRaw),
            }
          : null;

      const spark = normalizeSpark(json?.spark);
      const deltas = normalizeDeltas(json?.deltas);
      const breakdown = normalizeBreakdown(json?.breakdown);
      const windowInfo = normalizeWindow(json?.window);
      const inputsMeta = normalizeInputs(json?.inputs);

      const meta = {
        source: json?.source ?? 'liquidity-composite',
        generatedAt: json?.generatedAt ?? new Date().toISOString(),
        placeholder: Boolean(json?.placeholder),
        thresholds:
          json?.thresholds ??
          json?.config?.thresholds ??
          { ease: 0.5, riskOff: -0.5 },
        kalman: json?.kalman ?? json?.config?.kalman ?? null,
        weights: json?.weights ?? json?.config?.weights ?? null,
        stale: Boolean(json?.stale),
        config: json?.config ?? null,
        spark,
        deltas,
        breakdown,
        window: windowInfo,
        inputs: inputsMeta,
      };

      setCompositeSeries(series);
      setCompositeLatest(latest);
      setCompositeMeta(meta);

      markCompositeLive({
        value: Number.isFinite(latest?.level) ? Number(latest.level) : null,
        source: meta.source,
        stale: meta.stale,
        updatedAt: meta.generatedAt,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setCompositeError(message);
      markCompositeOffline({ lastError: message });
    } finally {
      if (compositeControllerRef.current === controller) {
        compositeControllerRef.current = null;
        setCompositeLoading(false);
      }
    }
  }, [markCompositeLive, markCompositeOffline]);

  const loadGlobalM2 = useCallback(async () => {
    if (m2ControllerRef.current) {
      m2ControllerRef.current.abort();
    }
    const controller = new AbortController();
    m2ControllerRef.current = controller;
    setM2Loading(true);
    setM2Error(null);
    try {
      const response = await fetch('/api/global/m2?days=365', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error || `HTTP ${response.status}`);
      }
      const series = Array.isArray(json?.data) ? json.data : [];
      setM2Series(series);
      const meta = {
        latest: Number.isFinite(json?.latest) ? Number(json.latest) : null,
        baseline: Number.isFinite(json?.baseline) ? Number(json.baseline) : null,
        asOf: json?.asOf ?? null,
        source: json?.source ?? 'global-m2-feed',
        stale: Boolean(json?.stale) || response.statusText === 'stale-cache',
      };
      setM2Meta(meta);
      markM2Live({
        value: meta.latest,
        source: meta.source,
        stale: meta.stale,
        updatedAt: meta.asOf ?? new Date().toISOString(),
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      setM2Error(message);
      markM2Offline({ lastError: message });
    } finally {
      if (m2ControllerRef.current === controller) {
        m2ControllerRef.current = null;
        setM2Loading(false);
      }
    }
  }, [markM2Live, markM2Offline]);

  useEffect(() => {
    loadLiquidityComposite();
    loadGlobalM2();
    return () => {
      if (compositeControllerRef.current) {
        compositeControllerRef.current.abort();
        compositeControllerRef.current = null;
      }
      if (m2ControllerRef.current) {
        m2ControllerRef.current.abort();
        m2ControllerRef.current = null;
      }
    };
  }, [loadLiquidityComposite, loadGlobalM2]);

  useEffect(() => {
    if (refreshToken === 0) return;
    loadLiquidityComposite();
    loadGlobalM2();
  }, [refreshToken, loadLiquidityComposite, loadGlobalM2]);

  useEffect(() => {
    if (!autoMode) return undefined;
    const id = setInterval(() => {
      loadLiquidityComposite();
      loadGlobalM2();
    }, 120_000);
    return () => clearInterval(id);
  }, [autoMode, loadLiquidityComposite, loadGlobalM2]);

  const memoCompositeSeries = useMemo(
    () => (Array.isArray(compositeSeries) ? compositeSeries : []),
    [compositeSeries],
  );

  const memoM2Series = useMemo(() => (Array.isArray(m2Series) ? m2Series : []), [m2Series]);

  const feedActive =
    liquidityCompositeStatus.live && globalM2Status.live && fedStatus.live && bocStatus.live;
  const refreshLabel = refreshing ? 'Refreshing…' : formatRefresh(lastManualRefresh);

  return (
    <div className='p-6 grid gap-6 terminal-grid'>
      <div className='flex flex-col gap-4 terminal-panel'>
        <div className='flex flex-wrap items-center justify-between gap-4'>
          <div className='terminal-heading'>
            <span className='cursor-dot' aria-hidden='true' />
            <h1 className='text-2xl font-semibold tracking-tight text-white'>Liquidity Metrics</h1>
            <ContextHelp title='Global Liquidity methodology'>
              <p>
                L<sub>t</sub> blends Global M2 YoY, balance sheets, USD liquidity, and global
                credit impulse. Inputs are normalized via rolling z-scores, smoothed with a Kalman
                filter, and classified into expansion / neutral / contraction regimes.
              </p>
            </ContextHelp>
          </div>
          <div className='flex items-center gap-3'>
            <LiveIndicator
              active={feedActive}
              label={feedActive ? 'Feeds streaming' : 'Feeds degraded'}
            />
            <ActionBar />
          </div>
        </div>
        <div className='status-strip'>
          <StatusTag
            label={formatStatusTag(liquidityCompositeStatus, 'Liquidity Composite')}
            color={liquidityCompositeStatus.live ? undefined : '#f87171'}
          />
          <StatusTag
            label={formatStatusTag(globalM2Status, 'Global M2 YoY')}
            color={globalM2Status.live ? undefined : '#f87171'}
          />
          <StatusTag
            label={formatStatusTag(fedStatus, 'Fed Funds')}
            color={fedStatus.live ? undefined : '#f87171'}
          />
          <StatusTag
            label={formatStatusTag(bocStatus, 'BoC Policy')}
            color={bocStatus.live ? undefined : '#f87171'}
          />
          <StatusTag label={`Mode: ${autoMode ? 'Auto' : 'Manual'}`} muted={!autoMode} />
          <StatusTag label={`Manual refresh ${refreshLabel}`} muted />
        </div>
      </div>

      <div className='terminal-panel'>
        <div className='kpi-row'>
          <GlobalLiquidityKpi
            className='flex-[1.2] min-w-[280px]'
            series={memoCompositeSeries}
            latest={compositeLatest}
            meta={compositeMeta}
            loading={compositeLoading}
            error={compositeError}
          />
          <UsPolicyKpi />
          <CaPolicyKpi />
        </div>
      </div>

      <div className='terminal-panel'>
        <GlobalM2Chart series={memoM2Series} meta={m2Meta} loading={m2Loading} error={m2Error} />
      </div>

      <div className='terminal-footer'>
        <span>Dashboard node · v0.3-alpha</span>
        <span>Latency &lt; 120ms</span>
        <span>ENV: staging</span>
      </div>
    </div>
  );
}

function formatRefresh(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatStatusTag(status, label) {
  if (!status) return `${label} · Pending`;
  if (status.live) return `${label} · Live`;
  return `${label} · Offline`;
}

function normalizeSpark(data) {
  if (!Array.isArray(data)) return [];
  return data
    .map((entry) => {
      const value = Number(entry?.value);
      const ts =
        typeof entry?.ts === 'number' && Number.isFinite(entry.ts)
          ? entry.ts
          : Date.parse(entry?.date ?? '');
      if (!Number.isFinite(value) || Number.isNaN(ts)) return null;
      return { ts, value };
    })
    .filter(Boolean);
}

function normalizeDeltas(data) {
  if (!data || typeof data !== 'object') return { smoothed: {}, raw: {} };
  const sanitizeBucket = (bucket) => {
    if (!bucket || typeof bucket !== 'object') return {};
    return Object.fromEntries(
      Object.entries(bucket).map(([key, value]) => {
        const num = Number(value);
        return [key, Number.isFinite(num) ? num : null];
      }),
    );
  };
  return {
    smoothed: sanitizeBucket(data.smoothed),
    raw: sanitizeBucket(data.raw),
  };
}

function normalizeBreakdown(data) {
  if (!data || typeof data !== 'object') return null;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => {
      const weight = Number(value?.weight);
      const z = Number(value?.z);
      const contribution = Number(value?.contribution);
      return [
        key,
        {
          weight: Number.isFinite(weight) ? weight : null,
          z: Number.isFinite(z) ? z : null,
          contribution: Number.isFinite(contribution) ? contribution : null,
        },
      ];
    }),
  );
}

function normalizeWindow(data) {
  if (!data || typeof data !== 'object') return null;
  const points = Number(data?.points);
  const start = typeof data?.start === 'string' ? data.start : null;
  const end = typeof data?.end === 'string' ? data.end : null;
  return {
    start,
    end,
    points: Number.isFinite(points) ? points : null,
  };
}

function normalizeInputs(data) {
  if (!data || typeof data !== 'object') return null;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => {
      const length = Number(value?.length);
      return [
        key,
        {
          placeholder: Boolean(value?.placeholder),
          source: typeof value?.source === 'string' ? value.source : null,
          length: Number.isFinite(length) ? length : null,
          meta: value?.meta ?? null,
        },
      ];
    }),
  );
}
