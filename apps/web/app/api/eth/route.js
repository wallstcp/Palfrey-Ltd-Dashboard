import { getSimpleSnapshot } from '../_shared/simplePriceCache.js';
import { isMockFeeds, mockLatencyMs } from '../../lib/env.js';

const COINGECKO_MARKET =
  'https://api.coingecko.com/api/v3/coins/ethereum?tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false';
const KRAKEN_TICK = 'https://api.kraken.com/0/public/Ticker?pair=XETHZUSD';
const CACHE_HEADERS = { 'cache-control': 'no-store' };

let cachedSnapshot = null;
let cachedAt = 0;
const FRESH_TTL_MS = 2 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;

function normalizeSnapshot(snapshot, source = 'coingecko') {
  if (!snapshot) return null;
  const value = Number(snapshot?.value ?? snapshot?.price);
  if (!Number.isFinite(value)) return null;
  const delta24hRaw = Number(snapshot?.delta24h ?? snapshot?.pct);
  const delta24h = Number.isFinite(delta24hRaw) ? Number(delta24hRaw.toFixed(4)) : null;
  const tsValue = snapshot?.ts ?? snapshot?.timestamp ?? snapshot?.updatedAt;
  const ts =
    typeof tsValue === 'string'
      ? tsValue
      : typeof tsValue === 'number'
      ? new Date(tsValue * (tsValue > 10_000_000_000 ? 1 : 1000)).toISOString()
      : new Date().toISOString();
  return {
    value,
    delta24h,
    source,
    ts,
  };
}

function buildBootstrap() {
  return {
    value: 3_450,
    delta24h: 0,
    source: 'bootstrap',
    ts: new Date().toISOString(),
  };
}

function storeSnapshot(snapshot) {
  const normalized = normalizeSnapshot(snapshot, snapshot?.source);
  if (normalized) {
    cachedSnapshot = normalized;
    cachedAt = Date.now();
  }
  return normalized;
}

function readCache({ allowStale = false } = {}) {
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

function parseGeckoMarket(json) {
  const market = json?.market_data;
  const value = Number(market?.current_price?.usd);
  const delta24h = Number(market?.price_change_percentage_24h);
  const updatedAt =
    typeof market?.last_updated === 'string'
      ? market.last_updated
      : json?.last_updated ?? new Date().toISOString();
  if (!Number.isFinite(value)) return null;
  return {
    value,
    delta24h: Number.isFinite(delta24h) ? delta24h : null,
    source: 'coingecko',
    ts: updatedAt,
  };
}

function parseKraken(json) {
  const row = json?.result?.XETHZUSD ?? Object.values(json?.result ?? {})[0];
  const last = Number(row?.c?.[0]);
  const open = Number(row?.o);
  if (!Number.isFinite(last)) return null;
  const delta24h =
    Number.isFinite(open) && open > 0 ? ((last / open) - 1) * 100 : null;
  return {
    value: last,
    delta24h: Number.isFinite(delta24h) ? delta24h : null,
    source: 'kraken',
    ts: new Date().toISOString(),
  };
}

async function fetchJson(url, timeoutMs = 9000, headers = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'user-agent': 'PalfreyDash/1.0 (https://palfrey.ltd)',
        ...headers,
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET() {
  if (isMockFeeds) {
    if (mockLatencyMs) {
      await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
    }
    const mock = {
      value: 3_480,
      delta24h: 1.7,
      source: 'mock',
      ts: new Date().toISOString(),
    };
    storeSnapshot(mock);
    return Response.json(mock, { headers: CACHE_HEADERS });
  }

  try {
    const simple = await getSimpleSnapshot('ethereum');
    if (simple) {
      const parsed = storeSnapshot({
        value: simple.value,
        delta24h: simple.delta24h,
        source: simple.source,
        ts: simple.ts,
      });
      if (parsed) {
        const init = simple.stale
          ? {
              headers: CACHE_HEADERS,
              status: 200,
              statusText: 'shared-cache',
            }
          : { headers: CACHE_HEADERS };
        const body = simple.stale
          ? {
              ...parsed,
              stale: true,
              source: `${parsed.source}+shared-cache`,
            }
          : parsed;
        return Response.json(body, init);
      }
    }
  } catch (error) {
    console.warn('[api/eth] shared simple snapshot failed', error);
  }

  let marketSnapshot = null;
  let krakenSnapshot = null;
  try {
    const [marketResult, krakenResult] = await Promise.allSettled([
      fetchJson(COINGECKO_MARKET, 7000, {
        'x-cg-demo-api-key': process.env.COINGECKO_API_KEY ?? undefined,
      }),
      fetchJson(KRAKEN_TICK, 5000),
    ]);
    if (marketResult.status === 'fulfilled') {
      marketSnapshot = parseGeckoMarket(marketResult.value);
    }
    if (krakenResult.status === 'fulfilled') {
      krakenSnapshot = parseKraken(krakenResult.value);
    }
  } catch (error) {
    console.warn('[api/eth] parallel fetch failed', error);
  }

  const preferredSnapshot = marketSnapshot ?? krakenSnapshot;
  if (preferredSnapshot) {
    const stored = storeSnapshot(preferredSnapshot);
    if (stored) {
      return Response.json(stored, {
        headers: CACHE_HEADERS,
      });
    }
  }

  const fresh = readCache();
  if (fresh) {
    return Response.json(fresh, { headers: CACHE_HEADERS });
  }

  const stale = readCache({ allowStale: true });
  if (stale) {
    return Response.json(stale, {
      headers: CACHE_HEADERS,
      status: 200,
      statusText: 'stale-cache',
    });
  }

  const bootstrap = storeSnapshot(buildBootstrap());
  if (bootstrap) {
    return Response.json(
      { ...bootstrap, stale: true, source: `${bootstrap.source}+placeholder` },
      {
        headers: CACHE_HEADERS,
        status: 200,
        statusText: 'bootstrap-placeholder',
      },
    );
  }

  return Response.json(
    {
      error: 'live feeds unavailable',
      source: 'unavailable',
      ts: new Date().toISOString(),
    },
    {
      headers: CACHE_HEADERS,
      status: 503,
      statusText: 'upstream-unavailable',
    },
  );
}
