import { NextResponse } from 'next/server';
import { createSnapshotCache } from '../_shared/snapshotCache.js';
import { isMockFeeds, mockLatencyMs } from '../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CACHE_HEADERS = { 'cache-control': 'no-store' };
const FRESH_TTL_MS = 2 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_URL =
  'https://query1.finance.yahoo.com/v7/finance/quote?symbols=%5ETNX';

const snapshotCache = createSnapshotCache({
  freshMs: FRESH_TTL_MS,
  staleMs: STALE_TTL_MS,
});

function toNumber(value) {
  if (value == null) return null;
  const num = typeof value === 'string' ? Number(value.replace(/[^0-9.+-]/g, '')) : Number(value);
  return Number.isFinite(num) ? num : null;
}

function toIsoSeconds(seconds) {
  if (!Number.isFinite(seconds)) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normaliseYield(raw) {
  const num = toNumber(raw);
  if (!Number.isFinite(num)) return null;
  const value = num > 20 ? num / 10 : num;
  return Number(value.toFixed(3));
}

function buildMock() {
  const now = new Date();
  const base = 3.85;
  const wiggle = Math.sin(now.getTime() / 3_600_000) * 0.06;
  const value = Number((base + wiggle).toFixed(3));
  return {
    value,
    delta: 0,
    pct: 0,
    bps: 0,
    as_of: now.toISOString(),
    source: 'mock-us10y-feed',
    ts: now.toISOString(),
  };
}

function buildPlaceholder() {
  const ts = new Date().toISOString();
  return {
    value: null,
    delta: null,
    pct: null,
    bps: null,
    as_of: null,
    source: 'bootstrap',
    ts,
    stale: true,
  };
}

function inferSource(url) {
  if (!url) return 'us10y-feed';
  if (/yahoo/i.test(url)) return 'yahoo-finance';
  if (/treasury/i.test(url)) return 'ustreasury';
  if (/fred/i.test(url)) return 'fred';
  if (/palfrey/i.test(url)) return 'palfrey-feed';
  return 'us10y-feed';
}

function parseQuote(payload, fallbackSource) {
  if (!payload) return null;

  if (typeof payload === 'number') {
    const value = normaliseYield(payload);
    if (!Number.isFinite(value)) return null;
    return {
      value,
      delta: null,
      pct: null,
      bps: null,
      as_of: new Date().toISOString(),
      source: fallbackSource,
      ts: new Date().toISOString(),
    };
  }

  const directValue = normaliseYield(payload?.value);
  if (Number.isFinite(directValue)) {
    const value = Number(directValue.toFixed(3));
    const delta = normaliseYield(payload.delta);
    const pct = toNumber(payload.pct);
    const bps = toNumber(payload.bps);
    const asOf =
      typeof payload.as_of === 'string'
        ? payload.as_of
        : typeof payload.asOf === 'string'
        ? payload.asOf
        : typeof payload.timestamp === 'string'
        ? payload.timestamp
        : null;

    return {
      value,
      delta: Number.isFinite(delta) ? Number(delta.toFixed(3)) : null,
      pct: Number.isFinite(pct) ? Number(pct.toFixed(3)) : null,
      bps: Number.isFinite(bps) ? Math.round(bps) : null,
      as_of: asOf,
      source: typeof payload.source === 'string' ? payload.source : fallbackSource,
      ts: payload.ts ?? new Date().toISOString(),
    };
  }

  if (Array.isArray(payload?.data) && payload.data.length) {
    const first = payload.data[0];
    const value = normaliseYield(first?.value);
    if (Number.isFinite(value)) {
      return parseQuote({ ...first, value }, payload?.source ?? fallbackSource);
    }
  }

  const yahoo = payload?.quoteResponse?.result?.[0];
  if (yahoo) {
    const value = normaliseYield(
      yahoo.regularMarketPrice ??
        yahoo.postMarketPrice ??
        yahoo.bid ??
        yahoo.ask,
    );
    if (!Number.isFinite(value)) return null;

    const prev = normaliseYield(yahoo.regularMarketPreviousClose);
    const change = normaliseYield(yahoo.regularMarketChange);
    const rawPct = toNumber(yahoo.regularMarketChangePercent);
    const delta = Number.isFinite(change)
      ? Number(change.toFixed(3))
      : Number.isFinite(prev)
      ? Number((value - prev).toFixed(3))
      : null;
    const pct = Number.isFinite(rawPct) ? Number(rawPct.toFixed(3)) : null;
    const bps =
      Number.isFinite(delta) ? Math.round(delta * 100) : Number.isFinite(rawPct) ? Math.round(rawPct * 100) : null;

    const asOf =
      toIsoSeconds(toNumber(yahoo.regularMarketTime)) ??
      toIsoSeconds(toNumber(yahoo.postMarketTime)) ??
      new Date().toISOString();

    return {
      value: Number(value.toFixed(3)),
      delta,
      pct,
      bps,
      as_of: asOf,
      source: fallbackSource ?? 'yahoo-finance',
      ts: new Date().toISOString(),
    };
  }

  return null;
}

async function fetchSnapshot(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        accept: 'application/json,text/plain;q=0.9',
        'user-agent': 'PalfreyDash/1.0 (+https://palfrey.ltd)',
      },
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const contentType = response.headers.get('content-type') ?? '';
    let payload;
    if (contentType.includes('application/json') || contentType.includes('+json')) {
      payload = await response.json();
    } else {
      const text = await response.text();
      try {
        payload = JSON.parse(text);
      } catch {
        return null;
      }
    }
    return parseQuote(payload, inferSource(url));
  } finally {
    clearTimeout(timer);
  }
}

async function getLiveSnapshot() {
  const urls = [];
  if (process.env.US10Y_FEED_URL) urls.push(process.env.US10Y_FEED_URL);
  if (process.env.NEXT_PUBLIC_US10Y_FEED_URL) {
    urls.push(process.env.NEXT_PUBLIC_US10Y_FEED_URL);
  }
  urls.push(DEFAULT_URL);

  for (const url of urls) {
    try {
      const snapshot = await fetchSnapshot(url);
      if (snapshot) return snapshot;
    } catch (error) {
      console.warn('[api/us10y] fetch failed:', error?.message ?? error);
    }
  }
  return null;
}

function respond(payload, init) {
  return NextResponse.json(payload, {
    headers: CACHE_HEADERS,
    ...(init ?? {}),
  });
}

export async function GET() {
  if (isMockFeeds) {
    if (mockLatencyMs) {
      await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
    }
    return respond(snapshotCache.write(buildMock()));
  }

  const fresh = snapshotCache.read();
  if (fresh) {
    return respond(fresh, { status: 200, statusText: 'cache-hit' });
  }

  const live = await getLiveSnapshot();
  if (live) {
    return respond(snapshotCache.write(live));
  }

  const stale = snapshotCache.read({ allowStale: true });
  if (stale) {
    return respond(stale, { status: 200, statusText: 'stale-cache' });
  }

  const placeholder = buildPlaceholder();
  return respond(
    { ...placeholder, source: `${placeholder.source}+placeholder` },
    { status: 200, statusText: 'placeholder' },
  );
}
