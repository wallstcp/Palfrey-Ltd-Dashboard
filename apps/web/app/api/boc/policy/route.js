import { NextResponse } from 'next/server';
import { isMockFeeds, mockLatencyMs } from '../../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const BOC_URL = 'https://www.bankofcanada.ca/valet/observations/SDC?recent=2&format=json';
const CACHE_HEADERS = { 'cache-control': 'no-store' };
const FRESH_TTL_MS = 2 * 60 * 1000;
const STALE_TTL_MS = 30 * 60 * 1000;

/**
 * @typedef {Object} PolicySnapshot
 * @property {number|null} value
 * @property {number|null} delta
 * @property {string|null} as_of
 * @property {string} source
 * @property {string} ts
 * @property {boolean} [stale]
 */
/** @type {PolicySnapshot|null} */
let cachedSnapshot = null;
let cachedAt = 0;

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

function parseBoc(json) {
  const observations = json?.observations;
  if (!Array.isArray(observations) || observations.length === 0) return null;
  const latest = observations[observations.length - 1];
  const prev = observations.length > 1 ? observations[observations.length - 2] : null;
  const value = latest?.SDC?.v ? Number(latest.SDC.v) : null;
  const prevValue = prev?.SDC?.v ? Number(prev.SDC.v) : null;
  const asOf = typeof latest?.d === 'string' ? latest.d : null;

  if (!Number.isFinite(value)) return null;
  const delta = Number.isFinite(prevValue) ? Number((value - prevValue).toFixed(2)) : null;

  return {
    value: Number(value.toFixed(2)),
    delta,
    as_of: asOf,
    source: 'bank-of-canada',
    ts: new Date().toISOString(),
  };
}

function buildMock() {
  const now = new Date();
  const base = 5.0;
  const wiggle = Math.sin(now.getTime() / 86_400_000) * 0.05;
  const value = Number((base + wiggle).toFixed(2));
  return {
    value,
    delta: 0,
    as_of: now.toISOString().slice(0, 10),
    source: 'mock-feed',
    ts: now.toISOString(),
  };
}

function buildBootstrap() {
  const ts = new Date().toISOString();
  return {
    value: null,
    delta: null,
    as_of: null,
    source: 'bootstrap',
    ts,
    stale: true,
  };
}

async function fetchJson(url, timeout = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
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
    const mock = storeSnapshot(buildMock());
    return respond(mock);
  }

  const fresh = readCache();
  if (fresh) {
    return respond(fresh, { status: 200, statusText: 'cache-hit' });
  }

  try {
    const json = await fetchJson(BOC_URL, 8000);
    const parsed = parseBoc(json);
    if (parsed) {
      return respond(storeSnapshot(parsed));
    }
  } catch (err) {
    console.error('[api/boc/policy] fetch failed:', err?.message || err);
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
