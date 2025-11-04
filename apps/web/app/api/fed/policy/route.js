import { NextResponse } from 'next/server';
import { isMockFeeds, mockLatencyMs } from '../../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const FRED_CSV =
  'https://r.jina.ai/http://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU';

const CACHE_HEADERS = { 'cache-control': 'no-store' };
const FRESH_TTL_MS = 2 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;

/** @type {{ value: number|null, delta: number|null, as_of: string|null, source: string, ts: string, stale?: boolean } | null} */
let cachedSnapshot = null;
let cachedAt = 0;

function toNum(value) {
  if (value == null) return null;
  const num =
    typeof value === 'string'
      ? Number(value.replace(/[^0-9.+-]/g, ''))
      : Number(value);
  return Number.isFinite(num) ? num : null;
}

function parseFredCsv(csv) {
  if (!csv) return null;
  const lines = csv.trim().split(/\r?\n/);
  let latest = null;
  let prev = null;
  for (let i = lines.length - 1; i >= 1; i -= 1) {
    const [date, raw] = (lines[i] || '').split(',');
    const value = toNum(raw);
    if (value == null) continue;
    if (!latest) {
      latest = { date, value: Number(value.toFixed(2)) };
    } else {
      prev = { date, value: Number(value.toFixed(2)) };
      break;
    }
  }
  if (!latest) return null;
  const delta = prev ? Number((latest.value - prev.value).toFixed(2)) : null;
  return {
    value: latest.value,
    delta,
    as_of: latest.date ?? null,
    source: 'fred-dfedtaru',
    ts: new Date().toISOString(),
  };
}

function buildMock() {
  const now = new Date();
  const base = 5.5;
  const wiggle = Math.sin(now.getTime() / 86_400_000) * 0.05;
  return {
    value: Number((base + wiggle).toFixed(2)),
    delta: 0,
    as_of: now.toISOString().slice(0, 10),
    source: 'mock-feed',
    ts: now.toISOString(),
  };
}

function buildBootstrap() {
  const now = new Date().toISOString();
  return {
    value: null,
    delta: null,
    as_of: null,
    source: 'bootstrap',
    ts: now,
    stale: true,
  };
}

function storeSnapshot(snapshot) {
  if (snapshot) {
    cachedSnapshot = snapshot;
    cachedAt = Date.now();
  }
  return snapshot;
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
  if (age > STALE_TTL_MS) {
    cachedSnapshot = null;
    cachedAt = 0;
  }
  return null;
}

async function getText(url, timeout = 8_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        accept: 'text/csv,*/*',
        'user-agent': 'PalfreyDash/1.0 (https://palfrey.ltd)',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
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
    return respond(storeSnapshot(buildMock()));
  }

  const fresh = readCache();
  if (fresh) {
    return respond(fresh, { status: 200, statusText: 'cache-hit' });
  }

  try {
    const csv = await getText(FRED_CSV, 8_000);
    const parsed = parseFredCsv(csv);
    if (parsed) {
      return respond(storeSnapshot(parsed));
    }
  } catch (error) {
    console.error('[api/fed/policy] fetch failed:', error?.message ?? error);
  }

  const stale = readCache({ allowStale: true });
  if (stale) {
    return respond(stale, { status: 200, statusText: 'stale-cache' });
  }

  const bootstrap = storeSnapshot(buildBootstrap());
  return respond(
    { ...bootstrap, source: `${bootstrap.source}+placeholder` },
    { status: 200, statusText: 'bootstrap-placeholder' },
  );
}
