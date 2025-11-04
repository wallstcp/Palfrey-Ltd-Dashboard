import { NextResponse } from 'next/server';
import { getSimpleSnapshot } from '../_shared/simplePriceCache.js';
import { isMockFeeds, mockLatencyMs } from '../../lib/env.js';

export const dynamic = 'force-dynamic';

const CACHE_HEADERS = { 'cache-control': 'no-store' } as const;
const BINANCE_URL = 'https://api.binance.com/api/v3/ticker/bookTicker?symbol=BTCUSDT';
const GECKO_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd' +
  '&include_24hr_change=true&include_last_updated_at=true';

type SpotSnapshot = {
  value: number;
  price: number;
  delta24h: number | null;
  ts: string;
  source: string;
  detail?: Record<string, unknown>;
  stale?: boolean;
};

let cachedSnapshot: SpotSnapshot | null = null;
let cachedAt = 0;
const FRESH_TTL_MS = 2 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;

function storeSnapshot(snapshot: SpotSnapshot | null) {
  if (snapshot) {
    cachedSnapshot = snapshot;
    cachedAt = Date.now();
  }
  return snapshot;
}

function readCache({ allowStale = false }: { allowStale?: boolean } = {}): SpotSnapshot | null {
  if (!cachedSnapshot) return null;
  const age = Date.now() - cachedAt;
  if (age <= FRESH_TTL_MS) {
    return { ...cachedSnapshot, stale: false };
  }
  if (allowStale && age <= STALE_TTL_MS) {
    return {
      ...cachedSnapshot,
      stale: true,
      source: `${cachedSnapshot.source}+stale-cache`,
    };
  }
  return null;
}

async function fetchJson(url: string, timeout = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

function buildMock(): SpotSnapshot {
  const now = new Date();
  const base = 67_800;
  const wave = Math.sin(now.getTime() / 120_000) * 220;
  const value = Number((base + wave).toFixed(2));
  const pct = Math.sin(now.getTime() / 86_400_000) * 2.4;
  return {
    value,
    price: value,
    delta24h: Number(pct.toFixed(2)),
    ts: now.toISOString(),
    source: 'mock-feed',
  };
}

function buildBootstrap(): SpotSnapshot {
  const now = new Date();
  return {
    value: 67_500,
    price: 67_500,
    delta24h: 0,
    ts: now.toISOString(),
    source: 'bootstrap',
  };
}

function respond(snapshot: SpotSnapshot, init?: ResponseInit) {
  return NextResponse.json(snapshot, {
    headers: CACHE_HEADERS,
    ...(init ?? {}),
  });
}

type BinanceTickerPayload = {
  bidPrice?: number | string;
  askPrice?: number | string;
};

type GeckoSpotPayload = {
  bitcoin?: {
    usd?: number;
    usd_24h_change?: number;
    last_updated_at?: number;
    [key: string]: unknown;
  };
};

function fromBinance(payload: unknown): SpotSnapshot | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const bid = Number((payload as BinanceTickerPayload).bidPrice);
  const ask = Number((payload as BinanceTickerPayload).askPrice);
  if (!Number.isFinite(bid) || !Number.isFinite(ask)) return null;
  const value = (bid + ask) / 2;
  return {
    value,
    price: value,
    delta24h: null,
    ts: new Date().toISOString(),
    source: 'binance',
  };
}

function fromGecko(payload: unknown): SpotSnapshot | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const entry = (payload as GeckoSpotPayload)?.bitcoin;
  const price = Number(entry?.usd);
  if (!Number.isFinite(price)) return null;
  const delta24 = Number(entry?.usd_24h_change);
  const ts =
    typeof entry?.last_updated_at === 'number'
      ? new Date(entry.last_updated_at * 1000).toISOString()
      : new Date().toISOString();
  return {
    value: price,
    price,
    delta24h: Number.isFinite(delta24) ? Number(delta24.toFixed(4)) : null,
    ts,
    source: 'coingecko',
    detail: entry ?? undefined,
  };
}

export async function GET() {
  if (isMockFeeds) {
    if (mockLatencyMs) {
      await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
    }
    const mock = buildMock();
    storeSnapshot(mock);
    return respond(mock);
  }

  try {
    const simple = await getSimpleSnapshot('bitcoin');
    if (simple) {
      const cached = storeSnapshot({
        value: simple.value,
        price: simple.value,
        delta24h: simple.delta24h ?? null,
        ts: simple.ts,
        source: simple.source,
      });
      if (cached) {
        const body = simple.stale
          ? {
              ...cached,
              stale: true,
              source: `${cached.source}+shared-cache`,
            }
          : cached;
        const init = simple.stale
          ? { status: 200, statusText: 'shared-cache' }
          : undefined;
        return respond(body, init);
      }
    }
  } catch (error) {
    console.warn('[api/btc] shared simple snapshot failed', error);
  }

  let geckoSnapshot: SpotSnapshot | null = null;
  let binanceSnapshot: SpotSnapshot | null = null;

  try {
    const [binanceResult, geckoResult] = await Promise.allSettled([
      fetchJson(BINANCE_URL),
      fetchJson(GECKO_URL),
    ]);

    if (binanceResult.status === 'fulfilled') {
      binanceSnapshot = fromBinance(binanceResult.value);
    }
    if (geckoResult.status === 'fulfilled') {
      geckoSnapshot = fromGecko(geckoResult.value);
    }
  } catch (error) {
    console.warn('[api/btc] aggregate fetch failed', error);
  }

  const merged: SpotSnapshot | null = (() => {
    if (geckoSnapshot) {
      return storeSnapshot({
        value: geckoSnapshot.value,
        price: geckoSnapshot.price,
        delta24h: Number.isFinite(geckoSnapshot.delta24h ?? NaN)
          ? geckoSnapshot.delta24h
          : null,
        ts: geckoSnapshot.ts,
        source: binanceSnapshot ? 'coingecko' : geckoSnapshot.source,
        detail: {
          coingecko: geckoSnapshot.detail ?? undefined,
          ...(binanceSnapshot ? { binance: binanceSnapshot } : {}),
        },
      });
    }
    if (binanceSnapshot) return storeSnapshot(binanceSnapshot);
    return null;
  })();

  if (merged) {
    return respond(merged);
  }

  const fresh = readCache();
  if (fresh) {
    return respond(fresh);
  }

  const stale = readCache({ allowStale: true });
  if (stale) {
    return respond(stale, { status: 200, statusText: 'stale-cache' });
  }

  const bootstrap = storeSnapshot(buildBootstrap());
  if (bootstrap) {
    return respond(
      { ...bootstrap, stale: true, source: `${bootstrap.source}+placeholder` },
      { status: 200, statusText: 'bootstrap-placeholder' },
    );
  }

  const unavailablePayload = {
    error: 'live feeds unavailable',
    source: 'unavailable',
    ts: new Date().toISOString(),
  };
  return NextResponse.json(unavailablePayload, {
    headers: CACHE_HEADERS,
    status: 503,
    statusText: 'upstream-unavailable',
  });
}
