const raw = process.env.NEXT_PUBLIC_USE_MOCK_FEEDS ?? process.env.MOCK_FEEDS;

export const isMockFeeds =
  raw === undefined ? false : /^(1|true|yes|on)$/i.test(String(raw).trim());

export const mockLatencyMs = Number(
  process.env.NEXT_PUBLIC_MOCK_LATENCY_MS ?? process.env.MOCK_LATENCY_MS ?? 0,
);
