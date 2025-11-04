import { isMockFeeds } from '../../lib/env.js';

const DEFAULT_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const DEFAULT_STALE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEFAULT_HEADERS = { 'Cache-Control': 'no-store' };

const globalCache = (globalThis.__palfreyOhlcCache =
  globalThis.__palfreyOhlcCache ?? new Map());

const DAY_MS = 24 * 60 * 60 * 1000;

const sanitizeHeaders = (input = {}) => {
  const out = {};
  Object.entries(input).forEach(([key, value]) => {
    if (typeof value === 'undefined' || value === null) return;
    out[key] = value;
  });
  return out;
};

async function fetchJson(url, timeoutMs = 6000, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'user-agent': 'PalfreyDash/1.0 (https://palfrey.ltd)',
        ...sanitizeHeaders(headers),
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

const normalizeSeries = (arr = []) =>
  arr
    .map((point) => ({
      ts: Number(point?.ts ?? point?.t ?? point?.date ?? point?.[0] ?? 0),
      value: Number(
        point?.value ??
          point?.y ??
          point?.[1] ??
          point?.close ??
          point?.price ??
          point?.[4] ??
          NaN,
      ),
    }))
    .filter((point) => Number.isFinite(point.ts) && Number.isFinite(point.value))
    .sort((a, b) => a.ts - b.ts);

const defaultGeckoMapper = (json) =>
  normalizeSeries((json?.prices ?? []).map(([ts, value]) => ({ ts, value })));

const defaultBinanceMapper = (rows) =>
  normalizeSeries((Array.isArray(rows) ? rows : []).map((row) => ({ ts: row?.[0], value: row?.[4] })));

const getCacheKey = (baseKey, days) => `${baseKey}::${days}`;

function readCache(baseKey, days, { allowStale = false } = {}) {
  const key = getCacheKey(baseKey, days);
  const entry = globalCache.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (now <= entry.expiresAt) {
    return { ...entry.payload };
  }
  const staleUntil = entry.staleUntil ?? entry.expiresAt;
  if (allowStale && now <= staleUntil) {
    return {
      ...entry.payload,
      stale: true,
      source: `${entry.payload.source ?? 'cache'} · cache`,
    };
  }
  if (now > staleUntil) globalCache.delete(key);
  return null;
}

function writeCache(baseKey, days, payload, { cacheTtlMs, staleTtlMs }) {
  const key = getCacheKey(baseKey, days);
  const now = Date.now();
  const stored = {
    ...payload,
    cachedAt: now,
  };
  globalCache.set(key, {
    payload: stored,
    expiresAt: now + (cacheTtlMs ?? DEFAULT_CACHE_TTL_MS),
    staleUntil: now + (staleTtlMs ?? DEFAULT_STALE_TTL_MS),
  });
  return stored;
}

function clampDays(days, maxDays) {
  if (!Number.isFinite(days)) return 1;
  return Math.min(Math.max(1, Math.floor(days)), maxDays);
}

function applyAnchor(series, anchorPrice) {
  if (!Number.isFinite(anchorPrice) || !series.length) return series;
  const copy = series.slice();
  const last = copy.at(-1) ?? {};
  copy[copy.length - 1] = {
    ...last,
    value: Number(anchorPrice.toFixed(2)),
  };
  return copy;
}

function buildMockSeries(days, anchorPrice, config = {}) {
  const {
    base = 100,
    driftDaily = 50,
    driftPct = 0.08,
    driftFloor = 5,
    amplitudePct = 0.02,
    amplitudeFloor = 2,
    pointsPerDay = 96,
    minPoints = 48,
    maxPoints = 480,
  } = config;

  const clampedDays = Math.max(days, 1);
  const spanMs = clampedDays * DAY_MS;
  const total = Math.max(Math.min(Math.round(clampedDays * pointsPerDay), maxPoints), minPoints);
  const step = Math.max(Math.round(spanMs / Math.max(total, 1)), 15 * 60 * 1000);
  const startTs = Date.now() - spanMs;

  const endValue = Number.isFinite(anchorPrice) ? anchorPrice : base;
  const drift = Number.isFinite(anchorPrice)
    ? Math.max(endValue * driftPct, driftFloor) * (Math.random() > 0.5 ? 1 : -1)
    : clampedDays * driftDaily;
  const startValue = endValue - drift;
  const amplitude = Math.max(
    (Number.isFinite(anchorPrice) ? endValue : base) * amplitudePct,
    amplitudeFloor,
  );

  const series = Array.from({ length: total }, (_, idx) => {
    const progress = total > 1 ? idx / (total - 1) : 0;
    const ts = startTs + idx * step;
    const baseLine = startValue + progress * drift;
    const wave = Math.sin(progress * Math.PI * Math.max(clampedDays, 1)) * amplitude;
    const noise = Math.sin((idx + 1) * 1.5) * amplitude * 0.1;
    const value = baseLine + wave + noise;
    return { ts: Math.round(ts), value: Number(value.toFixed(2)) };
  }).sort((a, b) => a.ts - b.ts);

  if (Number.isFinite(anchorPrice) && series.length) {
    series[series.length - 1].value = Number(anchorPrice.toFixed(2));
  }

  return series;
}

function shapePayload(series, source) {
  const sorted = normalizeSeries(series);
  const baseline = sorted[0]?.value ?? null;
  const latest = sorted.at(-1)?.value ?? null;
  return {
    data: sorted,
    baseline,
    latest,
    source,
    sampleCount: sorted.length,
  };
}

function buildFetchers({
  geckoId,
  geckoInterval,
  geckoHeaders,
  geckoTimeoutMs,
  binanceSymbol,
  binanceInterval,
  binanceTimeoutMs,
  binanceHeaders,
  binanceLimitCap,
  mapGecko,
  mapBinance,
}) {
  const geckoUrl = (days) =>
    `https://api.coingecko.com/api/v3/coins/${geckoId}/market_chart?vs_currency=usd&days=${days}&interval=${geckoInterval}`;
  const binanceUrl = (limit) =>
    `https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${binanceInterval}&limit=${limit}`;

  return {
    async fetchGecko(days) {
      const json = await fetchJson(geckoUrl(days), geckoTimeoutMs, geckoHeaders);
      return (mapGecko ?? defaultGeckoMapper)(json);
    },
    async fetchBinance(days) {
      const approxMinutes = Math.ceil(Math.max(days, 1) * 24 * 60);
      const limit = Math.max(10, Math.min(binanceLimitCap ?? 1000, approxMinutes));
      const json = await fetchJson(binanceUrl(limit), binanceTimeoutMs, binanceHeaders);
      return (mapBinance ?? defaultBinanceMapper)(json);
    },
  };
}

export function createMockSeriesFactory(config) {
  return (days, anchorPrice) => buildMockSeries(days, anchorPrice, config);
}

export function createOhlcHandler(options) {
  const {
    asset = 'asset',
    cacheKey = asset.toLowerCase(),
    geckoId,
    geckoInterval = 'minute',
    geckoTimeoutMs = 7000,
    geckoHeaders,
    binanceSymbol,
    binanceInterval = '1m',
    binanceTimeoutMs = 6000,
    binanceHeaders,
    binanceLimitCap = 1000,
    mapGecko,
    mapBinance,
    cacheTtlMs = DEFAULT_CACHE_TTL_MS,
    staleTtlMs = DEFAULT_STALE_TTL_MS,
    maxDays = 30,
    mockSeriesFactory,
    defaultSource = 'coingecko',
    headers = DEFAULT_HEADERS,
  } = options;

  if (!geckoId) throw new Error(`[createOhlcHandler] Missing geckoId for ${asset}`);
  if (!binanceSymbol) throw new Error(`[createOhlcHandler] Missing binanceSymbol for ${asset}`);

  const mockFactory =
    typeof mockSeriesFactory === 'function'
      ? mockSeriesFactory
      : (days, anchorPrice) => buildMockSeries(days, anchorPrice, {});

  const fetchers = buildFetchers({
    geckoId,
    geckoInterval,
    geckoHeaders: {
      'x-cg-demo-api-key': process.env.COINGECKO_API_KEY ?? undefined,
      ...sanitizeHeaders(geckoHeaders),
    },
    geckoTimeoutMs,
    binanceSymbol,
    binanceInterval,
    binanceHeaders,
    binanceTimeoutMs,
    binanceLimitCap,
    mapGecko,
    mapBinance,
  });

  return async function handler(req) {
    const { searchParams } = new URL(req.url);
    const rawDays = Number(searchParams.get('days') ?? 1);
    const days = clampDays(rawDays, maxDays);
    const anchor = Number(searchParams.get('anchor'));
    const anchorPrice = Number.isFinite(anchor) ? anchor : null;

    if (isMockFeeds) {
      const mockData = mockFactory(days, anchorPrice);
      const payload = shapePayload(mockData, 'mock');
      return Response.json(payload, { headers });
    }

    const cached = readCache(cacheKey, days);
    if (cached) {
      return Response.json(cached, { headers });
    }

    const stale = readCache(cacheKey, days, { allowStale: true });

    let series = null;
    let source = defaultSource;

    try {
      const [geckoResult, binanceResult] = await Promise.allSettled([
        fetchers.fetchGecko(days),
        fetchers.fetchBinance(days),
      ]);

      if (geckoResult.status === 'fulfilled' && geckoResult.value?.length) {
        series = geckoResult.value;
        source = 'coingecko';
      } else if (binanceResult.status === 'fulfilled' && binanceResult.value?.length) {
        series = binanceResult.value;
        source = 'binance';
      }
    } catch (error) {
      console.warn(`[${asset} ohlc] parallel fetch failed`, error);
    }

    if (Array.isArray(series) && series.length) {
      const anchored = applyAnchor(series, anchorPrice);
      const payload = shapePayload(anchored, source);
      const stored = writeCache(cacheKey, days, payload, { cacheTtlMs, staleTtlMs });
      return Response.json(stored, { headers });
    }

    if (stale) {
      return Response.json(stale, {
        headers,
        status: 200,
        statusText: 'stale-cache',
      });
    }

    const fallbackSeries = mockFactory(days, anchorPrice);
    const fallback = {
      ...shapePayload(fallbackSeries, 'fallback'),
      placeholder: true,
    };
    return Response.json(fallback, {
      headers,
      status: 200,
      statusText: 'fallback',
    });
  };
}
