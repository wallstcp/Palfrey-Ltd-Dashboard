import { createSnapshotCache } from '../_shared/snapshotCache.js';
import { isMockFeeds, mockLatencyMs } from '../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DAY_MS = 86_400_000;
const FRESH_MS = 90 * 1000;
const STALE_MS = 15 * 60 * 1000;
const BASE_SOURCE = 'cad-usd';
const MAX_POINTS = 365;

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
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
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
    const ts =
      typeof point?.ts === 'number' && Number.isFinite(point.ts)
        ? point.ts
        : date
        ? Date.parse(`${date}T00:00:00Z`)
        : null;
    const value = toNumber(point?.value);
    if (!Number.isFinite(ts) || !Number.isFinite(value)) continue;
    const iso = new Date(ts).toISOString();
    if (!dedup.has(iso) || dedup.get(iso).ts < ts) {
      dedup.set(iso, {
        date: iso.slice(0, 10),
        ts,
        value: Number(value.toFixed(6)),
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
    value: latest.value,
    as_of: new Date(latest.ts).toISOString(),
    delta1d: Number.isFinite(delta) ? Number(delta.toFixed(5)) : null,
    pct1d: Number.isFinite(pct) ? Number(pct.toFixed(4)) : null,
  };
}

function buildMockSeries() {
  const now = Date.now();
  const points = [];
  for (let i = MAX_POINTS - 1; i >= 0; i -= 1) {
    const ts = now - i * DAY_MS;
    const base = 0.74;
    const seasonal = Math.sin((now / DAY_MS - i) / 9) * 0.01;
    const drift = (i / MAX_POINTS) * 0.005;
    const value = base + seasonal - drift;
    points.push({
      ts,
      value: Number(value.toFixed(4)),
    });
  }
  return normaliseSeries(points);
}

function buildMockPayload() {
  const series = buildMockSeries();
  const latest = computeLatest(series);
  return {
    symbol: 'CADUSD',
    series,
    latest: latest
      ? { ...latest, source: `${BASE_SOURCE}+mock` }
      : null,
    meta: {
      placeholder: true,
      source: `${BASE_SOURCE}+mock`,
    },
  };
}

function buildPlaceholderPayload() {
  return {
    symbol: 'CADUSD',
    series: [],
    latest: null,
    meta: {
      placeholder: true,
      source: `${BASE_SOURCE}+placeholder`,
    },
  };
}

function parseValetObservations(json, { invert = false } = {}) {
  const observations = Array.isArray(json?.observations) ? json.observations : [];
  const series = [];
  for (const row of observations) {
    const date = typeof row?.d === 'string' ? row.d : null;
    if (!date) continue;
    const fxField = Object.keys(row).find((key) => /^FX(CAD|USD)/.test(key));
    if (!fxField) continue;
    const valueRaw = toNumber(row[fxField]?.v ?? row[fxField]?.value ?? row[fxField]);
    if (!Number.isFinite(valueRaw)) continue;
    const value = invert && valueRaw !== 0 ? 1 / valueRaw : valueRaw;
    series.push({ date, value });
  }
  return normaliseSeries(series);
}

async function fetchValetSeries(symbol, { invert = false, recent = 320 } = {}) {
  const baseUrl = `https://www.bankofcanada.ca/valet/observations/${symbol}/json`;
  const url = `${baseUrl}?recent=${recent}`;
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
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const json = await response.json();
    const series = parseValetObservations(json, { invert });
    if (!series.length) return null;
    return {
      series,
      source: invert ? 'bank-of-canada+inverted' : 'bank-of-canada',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveSeries() {
  const customUrl = process.env.CAD_USD_FEED_URL ?? process.env.NEXT_PUBLIC_CAD_USD_FEED_URL;
  if (customUrl) {
    try {
      const response = await fetch(customUrl, {
        cache: 'no-store',
        headers: {
          accept: 'application/json,text/plain;q=0.9',
        },
      });
      if (response.ok) {
        const json = await response.json();
        const series = normaliseSeries(json?.series ?? json);
        if (series.length) {
          return { series, source: 'custom-cad-usd-feed' };
        }
      }
    } catch (error) {
      console.warn('[api/cad-usd] custom feed failed:', error?.message ?? error);
    }
  }

  const candidates = [
    () => fetchValetSeries('FXCADUSD', { invert: false, recent: 360 }),
    () => fetchValetSeries('FXUSDCAD', { invert: true, recent: 360 }),
  ];

  for (const attempt of candidates) {
    try {
      const result = await attempt();
      if (result) return result;
    } catch (error) {
      console.warn('[api/cad-usd] provider fetch failed:', error?.message ?? error);
    }
  }

  return null;
}

function shapePayload(series, source) {
  const latest = computeLatest(series);
  const spark = series.slice(-60).map((point) => ({
    ts: point.ts,
    value: point.value,
  }));

  return {
    symbol: 'CADUSD',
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
