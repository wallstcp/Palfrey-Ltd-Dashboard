import { NextResponse } from 'next/server';
import { createSnapshotCache } from '../_shared/snapshotCache.js';
import { isMockFeeds, mockLatencyMs } from '../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CACHE_HEADERS = { 'cache-control': 'no-store' };
const FRESH_TTL_MS = 2 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_URL = 'https://query1.finance.yahoo.com/v7/finance/quote?symbols=DX-Y.NYB';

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

function buildMock() {
  const now = new Date();
  const base = 103.8;
  const wiggle = Math.sin(now.getTime() / 3_600_000) * 0.35;
  const value = Number((base + wiggle).toFixed(2));
  return {
    value,
    delta: 0,
    pct: 0,
    as_of: now.toISOString(),
    source: 'mock-dxy-feed',
    ts: now.toISOString(),
  };
}

function buildPlaceholder() {
  const ts = new Date().toISOString();
  return {
    value: null,
    delta: null,
    pct: null,
    as_of: null,
    source: 'bootstrap',
    ts,
    stale: true,
  };
}

function inferSource(url) {
  if (!url) return 'dxy-feed';
  if (/yahoo/i.test(url)) return 'yahoo-finance';
  if (/stooq/i.test(url)) return 'stooq';
  if (/alphavantage/i.test(url)) return 'alpha-vantage';
  if (/palfrey/i.test(url)) return 'palfrey-feed';
  return 'dxy-feed';
}

function parseQuote(payload, fallbackSource) {
  if (!payload) return null;

  if (typeof payload === 'number') {
    const value = Number(payload.toFixed(2));
    return {
      value,
      delta: null,
      pct: null,
      as_of: new Date().toISOString(),
      source: fallbackSource,
      ts: new Date().toISOString(),
    };
  }

  const rawDirect = toNumber(payload?.value);
  if (Number.isFinite(rawDirect)) {
    const value = Number(rawDirect.toFixed(2));
    const delta = toNumber(payload.delta);
    const pct = toNumber(payload.pct);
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
      delta: Number.isFinite(delta) ? Number(delta.toFixed(2)) : null,
      pct: Number.isFinite(pct) ? Number(pct.toFixed(2)) : null,
      as_of: asOf,
      source: typeof payload.source === 'string' ? payload.source : fallbackSource,
      ts: payload.ts ?? new Date().toISOString(),
    };
  }

  if (Array.isArray(payload?.data) && payload.data.length) {
    const first = payload.data[0];
    const value = toNumber(first?.value);
    if (Number.isFinite(value)) {
      return parseQuote({ ...first, value }, payload?.source ?? fallbackSource);
    }
  }

  const yahoo = payload?.quoteResponse?.result?.[0];
  if (yahoo) {
    const value =
      toNumber(yahoo.regularMarketPrice) ??
      toNumber(yahoo.postMarketPrice) ??
      toNumber(yahoo.bid) ??
      toNumber(yahoo.ask);
    if (!Number.isFinite(value)) return null;

    const prev = toNumber(yahoo.regularMarketPreviousClose);
    const change = toNumber(yahoo.regularMarketChange);
    const delta = Number.isFinite(change)
      ? Number(change.toFixed(2))
      : Number.isFinite(prev)
      ? Number((value - prev).toFixed(2))
      : null;

    const pct = toNumber(yahoo.regularMarketChangePercent);
    const asOf =
      toIsoSeconds(toNumber(yahoo.regularMarketTime)) ??
      toIsoSeconds(toNumber(yahoo.postMarketTime)) ??
      new Date().toISOString();

    return {
      value: Number(value.toFixed(2)),
      delta,
      pct: Number.isFinite(pct) ? Number(pct.toFixed(2)) : null,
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
  if (process.env.DXY_FEED_URL) urls.push(process.env.DXY_FEED_URL);
  if (process.env.NEXT_PUBLIC_DXY_FEED_URL) urls.push(process.env.NEXT_PUBLIC_DXY_FEED_URL);
  urls.push(DEFAULT_URL);

  for (const url of urls) {
    try {
      const snapshot = await fetchSnapshot(url);
      if (snapshot) return snapshot;
    } catch (error) {
      console.warn('[api/dxy] fetch failed:', error?.message ?? error);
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
