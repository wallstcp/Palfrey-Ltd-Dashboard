import { isMockFeeds } from '../../lib/env.js';

const SUPPORTED_IDS = ['bitcoin', 'ethereum', 'solana'];
const SIMPLE_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=' +
  SUPPORTED_IDS.join(',') +
  '&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true&precision=full';

const TTL_MS = 45_000;
const FRESH_WINDOW_MS = 2 * 60 * 1000;

/**
 * @typedef {Object} SimpleSnapshot
 * @property {number} value
 * @property {number | null} delta24h
 * @property {string} ts
 * @property {string} source
 * @property {boolean} stale
 * @property {number} fetchedAt
 */

/** @type {Record<string, SimpleSnapshot> | null} */
let cachedMap = null;
let cachedAt = 0;
/** @type {Promise<Record<string, SimpleSnapshot>> | null} */
let inflight = null;

async function fetchSimplePrice() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(SIMPLE_URL, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'user-agent': 'PalfreyDash/1.0 (https://palfrey.ltd)',
        'x-cg-demo-api-key': process.env.COINGECKO_API_KEY ?? undefined,
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = await response.json();
    const fetchedAt = Date.now();
    const map = {};
    SUPPORTED_IDS.forEach((id) => {
      const node = json?.[id];
      const value = Number(node?.usd);
      if (!Number.isFinite(value)) return;
      const deltaRaw = Number(node?.usd_24h_change);
      const delta24h = Number.isFinite(deltaRaw) ? Number(deltaRaw.toFixed(4)) : null;
      const updatedRaw = node?.last_updated_at;
      const ts =
        typeof updatedRaw === 'number'
          ? new Date(updatedRaw * 1000).toISOString()
          : new Date().toISOString();
      map[id] = {
        value,
        delta24h,
        ts,
        source: 'coingecko',
        fetchedAt,
        stale: false,
      };
    });
    return map;
  } finally {
    clearTimeout(timeout);
  }
}

async function ensureSimpleMap() {
  if (isMockFeeds) return null;
  const now = Date.now();
  if (cachedMap && now - cachedAt < TTL_MS) {
    return cachedMap;
  }
  if (inflight) {
    try {
      return await inflight;
    } catch {
      inflight = null;
      return null;
    }
  }
  inflight = fetchSimplePrice()
    .then((map) => {
      cachedMap = map;
      cachedAt = Date.now();
      inflight = null;
      return map;
    })
    .catch((error) => {
      console.warn('[simplePriceCache] fetch failed', error);
      inflight = null;
      return null;
    });
  return inflight;
}

/**
 * @param {string} assetId
 * @returns {Promise<SimpleSnapshot | null>}
 */
export async function getSimpleSnapshot(assetId) {
  if (!SUPPORTED_IDS.includes(assetId)) {
    return null;
  }
  const map = await ensureSimpleMap();
  if (!map) return null;
  const entry = map[assetId];
  if (!entry) return null;
  const age = Date.now() - entry.fetchedAt;
  const stale = age > FRESH_WINDOW_MS;
  return { ...entry, stale };
}

export function invalidateSimpleCache() {
  cachedMap = null;
  cachedAt = 0;
  inflight = null;
}
