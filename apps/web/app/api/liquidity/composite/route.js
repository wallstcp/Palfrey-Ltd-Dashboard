import { createSnapshotCache } from '../../_shared/snapshotCache.js';
import {
  buildLiquidityComposite,
  describeCompositeConfig,
} from '../../../lib/liquidity/composite.js';
import { isMockFeeds } from '../../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CACHE = createSnapshotCache({
  freshMs: 5 * 60 * 1000,
  staleMs: 30 * 60 * 1000,
});

const BASE_SOURCE = 'liquidity-composite';

function respond(body, init) {
  return Response.json(
    body,
    init
      ? {
          ...init,
          headers: { 'cache-control': 'no-store' },
        }
      : {
          headers: { 'cache-control': 'no-store' },
        },
  );
}

function shapePayload(result) {
  const config = describeCompositeConfig();
  const placeholder = Boolean(result?.placeholder);
  const source =
    placeholder || isMockFeeds ? `${BASE_SOURCE}+placeholder` : BASE_SOURCE;

  return {
    ...result,
    generatedAt: new Date().toISOString(),
    placeholder,
    config,
    source,
  };
}

export async function GET() {
  const cached = CACHE.read();
  if (cached) {
    return respond(cached);
  }

  try {
    const composite = await buildLiquidityComposite();
    const payload = shapePayload(composite);
    CACHE.write(payload);
    return respond(payload);
  } catch (error) {
    console.warn('[api/liquidity/composite] build failed:', error);
  }

  const stale = CACHE.read({ allowStale: true });
  if (stale) {
    return respond(stale, { status: 200, statusText: 'stale-cache' });
  }

  return respond(
    { error: 'liquidity composite unavailable', source: `${BASE_SOURCE}+error` },
    { status: 503, statusText: 'offline' },
  );
}
