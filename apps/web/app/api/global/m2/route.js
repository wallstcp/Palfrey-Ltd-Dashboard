export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DAY_MS = 86_400_000;
const MIN_DAYS = 30;
const MAX_DAYS = 1_095; // ~3 years cap
const DEFAULT_DAYS = 365;
const CACHE_HEADERS = { 'cache-control': 'no-store' };
const FRESH_TTL_MS = 5 * 60 * 1000; // 5 minutes
const STALE_TTL_MS = 30 * 60 * 1000; // 30 minutes

const GLOBAL_FEED_URL =
  process.env.GLOBAL_M2_FEED_URL ??
  process.env.NEXT_PUBLIC_GLOBAL_M2_FEED_URL ??
  null;

const cacheStore =
  globalThis.__globalM2Cache ??
  (globalThis.__globalM2Cache = new Map());

function clampDays(value) {
  if (!Number.isFinite(value)) return DEFAULT_DAYS;
  return Math.min(Math.max(Math.floor(value), MIN_DAYS), MAX_DAYS);
}

function noise(seed, index) {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

function buildPlaceholder(days, seed = Math.floor(Date.now() / DAY_MS)) {
  const total = clampDays(days);
  const startTs = Date.now() - (total - 1) * DAY_MS;
  let level = 980;
  const series = [];
  for (let i = 0; i < total; i += 1) {
    const trend = 0.00065 + (noise(seed, i) - 0.5) * 0.0011;
    level *= 1 + trend;
    const seasonal =
      Math.sin((i + seed % 21) / 13.5) * 0.6 +
      Math.sin((i + seed % 9) / 47.0) * 0.35;
    const value = level + seasonal;
    const ts = startTs + i * DAY_MS;
    series.push({
      ts,
      value: Number(value.toFixed(2)),
    });
  }
  return series;
}

function normalizeSeries(series = []) {
  return series
    .map((entry, index) => {
      const rawTs =
        entry?.ts ??
        entry?.t ??
        entry?.time ??
        entry?.date ??
        entry?.x ??
        index;
      const ts =
        typeof rawTs === 'number' && Number.isFinite(rawTs)
          ? rawTs
          : Number.isFinite(Date.parse(rawTs))
          ? Date.parse(rawTs)
          : index;
      const rawVal =
        entry?.value ??
        entry?.y ??
        entry?.close ??
        entry?.price ??
        entry?.[1];
      const value = Number(rawVal);
      if (!Number.isFinite(ts) || !Number.isFinite(value)) return null;
      return { ts, value };
    })
    .filter(Boolean)
    .sort((a, b) => a.ts - b.ts);
}

function shapePayload(data, source) {
  const series = normalizeSeries(data);
  const first = series[0] ?? null;
  const last = series.at(-1) ?? null;
  return {
    data: series,
    baseline: first?.value ?? null,
    latest: last?.value ?? null,
    asOf: last ? new Date(last.ts).toISOString() : new Date().toISOString(),
    source,
  };
}

function cacheKey(days) {
  return `days:${clampDays(days)}`;
}

function writeCache(days, payload) {
  cacheStore.set(cacheKey(days), {
    payload,
    cachedAt: Date.now(),
  });
  return payload;
}

function readCache(days, { allowStale = false } = {}) {
  const entry = cacheStore.get(cacheKey(days));
  if (!entry) return null;
  const age = Date.now() - entry.cachedAt;
  if (age <= FRESH_TTL_MS) {
    return { ...entry.payload, stale: false };
  }
  if (allowStale && age <= STALE_TTL_MS) {
    return {
      ...entry.payload,
      stale: true,
      source: `${entry.payload.source}+stale-cache`,
    };
  }
  if (age > STALE_TTL_MS) {
    cacheStore.delete(cacheKey(days));
  }
  return null;
}

async function fetchExternalSeries(days) {
  if (!GLOBAL_FEED_URL) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(GLOBAL_FEED_URL, {
        cache: 'no-store',
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      const data = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json)
        ? json
        : null;
      if (!data) return null;
      const payload = shapePayload(
        clampDays(days) === data.length ? data : data.slice(-clampDays(days)),
        json?.source ?? 'global-m2-feed',
      );
      return payload;
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.warn('[api/global/m2] external feed failed:', error?.message ?? error);
    return null;
  }
}

function respond(body, init) {
  return Response.json(
    body,
    init
      ? { ...init, headers: CACHE_HEADERS }
      : { headers: CACHE_HEADERS },
  );
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const requestedDays = clampDays(Number(searchParams.get('days')));

  const cached = readCache(requestedDays);
  if (cached) {
    return respond(cached);
  }

  const external = await fetchExternalSeries(requestedDays);
  if (external) {
    writeCache(requestedDays, external);
    return respond(external);
  }

  const stale = readCache(requestedDays, { allowStale: true });
  if (stale) {
    return respond(stale, { status: 200, statusText: 'stale-cache' });
  }

  const placeholderSeries = buildPlaceholder(requestedDays);
  const placeholderPayload = shapePayload(
    placeholderSeries,
    'placeholder',
  );
  writeCache(requestedDays, placeholderPayload);

  return respond(
    {
      ...placeholderPayload,
      stale: true,
      source: `${placeholderPayload.source}+synthetic`,
    },
    { status: 200, statusText: 'placeholder' },
  );
}
