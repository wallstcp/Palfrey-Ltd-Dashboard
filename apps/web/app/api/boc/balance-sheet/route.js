import { createSnapshotCache } from '../../_shared/snapshotCache.js';
import { isMockFeeds, mockLatencyMs } from '../../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DAY_MS = 86_400_000;
const FRESH_MS = 120 * 1000;
const STALE_MS = 30 * 60 * 1000;
const BASE_SOURCE = 'boc-balance-sheet';
const MAX_POINTS = 520;

const snapshotCache = createSnapshotCache({
  freshMs: FRESH_MS,
  staleMs: STALE_MS,
});

function respond(body, init) {
  return Response.json(body, {
    headers: { 'cache-control': 'no-store' },
    ...(init ?? {}),
  });
}

function toNumber(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^0-9.+-]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function normaliseSeries(series) {
  if (!Array.isArray(series)) return [];
  const dedup = new Map();
  for (const point of series) {
    const date = typeof point?.date === 'string' ? point.date : null;
    const ts = Number.isFinite(point?.ts)
      ? Number(point.ts)
      : date
      ? Date.parse(`${date}T00:00:00Z`)
      : null;
    const rawValue = toNumber(point?.value);
    if (!Number.isFinite(ts) || !Number.isFinite(rawValue)) continue;
    const value = Number(rawValue.toFixed(3));
    const iso = new Date(ts).toISOString();
    if (!dedup.has(iso) || dedup.get(iso).ts < ts) {
      dedup.set(iso, {
        date: iso.slice(0, 10),
        ts,
        value,
      });
    }
  }
  return Array.from(dedup.values())
    .sort((a, b) => a.ts - b.ts)
    .slice(-MAX_POINTS);
}

function computeLatest(series) {
  if (!series.length) return null;
  const latest = series.at(-1);
  const prev = series.length > 1 ? series.at(-2) : null;
  const delta = prev ? latest.value - prev.value : null;
  const pct =
    prev && prev.value !== 0 ? ((latest.value - prev.value) / Math.abs(prev.value)) * 100 : null;
  return {
    value: Number(latest.value.toFixed(3)),
    as_of: new Date(latest.ts).toISOString(),
    delta1p: Number.isFinite(delta) ? Number(delta.toFixed(3)) : null,
    pct1p: Number.isFinite(pct) ? Number(pct.toFixed(3)) : null,
  };
}

function buildMockSeries() {
  const now = Date.now();
  const points = [];
  for (let i = MAX_POINTS - 1; i >= 0; i -= 1) {
    const ts = now - i * 7 * DAY_MS;
    const base = 950 + Math.sin((now / DAY_MS - i * 7) / 20) * 18;
    const drift = (i / MAX_POINTS) * 40;
    const value = base + drift;
    points.push({ ts, value });
  }
  return normaliseSeries(points);
}

function buildMockPayload() {
  const series = buildMockSeries();
  const latest = computeLatest(series);
  return {
    series,
    latest: latest
      ? {
          ...latest,
          source: `${BASE_SOURCE}+mock`,
        }
      : null,
    spark: series.slice(-104).map((point) => ({
      ts: point.ts,
      value: point.value,
    })),
    meta: {
      placeholder: true,
      source: `${BASE_SOURCE}+mock`,
      unit: 'cad-billions',
    },
  };
}

function buildPlaceholderPayload() {
  return {
    series: [],
    latest: null,
    spark: [],
    meta: {
      placeholder: true,
      source: `${BASE_SOURCE}+placeholder`,
      unit: 'cad-billions',
    },
  };
}

function parseValetObservations(json, field, { scale = 1 } = {}) {
  const observations = Array.isArray(json?.observations) ? json.observations : [];
  const series = [];
  for (const row of observations) {
    const date = typeof row?.d === 'string' ? row.d : null;
    if (!date) continue;
    const node = row?.[field];
    const valueRaw = toNumber(node?.v ?? node?.value ?? node);
    if (!Number.isFinite(valueRaw)) continue;
    const value = valueRaw * scale;
    series.push({ date, value });
  }
  return normaliseSeries(series);
}

async function fetchValetSeries(symbol, { recent = 520, scale = 1 } = {}) {
  const url = `https://www.bankofcanada.ca/valet/observations/${symbol}/json?recent=${recent}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'user-agent': 'PalfreyDash/1.0 (+https://palfrey.ltd)',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    const series = parseValetObservations(json, symbol, { scale });
    if (!series.length) return null;
    return { series, source: `bank-of-canada+${symbol.toLowerCase()}` };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveSeries() {
  const overrideUrl =
    process.env.BOC_BALANCE_FEED_URL ?? process.env.NEXT_PUBLIC_BOC_BALANCE_FEED_URL;
  if (overrideUrl) {
    try {
      const response = await fetch(overrideUrl, {
        cache: 'no-store',
        headers: { accept: 'application/json,text/plain;q=0.9' },
      });
      if (response.ok) {
        const json = await response.json();
        const series = normaliseSeries(json?.series ?? json);
        if (series.length) {
          return { series, source: 'custom-boc-balance-feed' };
        }
      }
    } catch (error) {
      console.warn('[api/boc/balance-sheet] custom feed failed:', error?.message ?? error);
    }
  }

  const candidates = [
    () => fetchValetSeries('BOPUTOTL', { recent: 520, scale: 0.001 }),
    () => fetchValetSeries('BOSCBB', { recent: 520, scale: 0.001 }),
  ];

  for (const attempt of candidates) {
    try {
      const result = await attempt();
      if (result) return result;
    } catch (error) {
      console.warn('[api/boc/balance-sheet] provider fetch failed:', error?.message ?? error);
    }
  }

  return null;
}

function shapePayload(series, source) {
  const latest = computeLatest(series);
  const spark = series.slice(-104).map((point) => ({
    ts: point.ts,
    value: point.value,
  }));

  return {
    series,
    latest: latest
      ? {
          ...latest,
          source,
        }
      : null,
    spark,
    meta: {
      source,
      placeholder: false,
      unit: 'cad-billions',
      window: {
        start: series[0]?.date ?? null,
        end: series.at(-1)?.date ?? null,
        points: series.length,
      },
    },
  };
}

export async function GET() {
  if (isMockFeeds) {
    if (mockLatencyMs) {
      await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
    }
    return respond(snapshotCache.write(buildMockPayload()));
  }

  const cached = snapshotCache.read();
  if (cached) {
    return respond(cached, { status: 200, statusText: 'cache-hit' });
  }

  const result = await fetchLiveSeries();
  if (result && Array.isArray(result.series) && result.series.length) {
    const payload = shapePayload(result.series, result.source ?? BASE_SOURCE);
    snapshotCache.write(payload);
    return respond(payload, { status: 200, statusText: 'live' });
  }

  const stale = snapshotCache.read({ allowStale: true });
  if (stale) {
    return respond(stale, { status: 200, statusText: 'stale-cache' });
  }

  const placeholder = buildPlaceholderPayload();
  snapshotCache.write(placeholder);
  return respond(placeholder, { status: 200, statusText: 'placeholder' });
}

