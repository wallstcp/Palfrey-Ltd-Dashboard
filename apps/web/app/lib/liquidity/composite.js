const DAY_MS = 86_400_000;

const RAW_WEIGHTS = {
  walcl: 0.25,
  dxyDelta20d: 0.18,
  dgs10Delta20d: 0.18,
  globalM2YoY: 0.16,
  stablecoinYoY: 0.13,
  creditImpulse3m: 0.1,
};

const WEIGHT_SUM = Object.values(RAW_WEIGHTS).reduce((acc, value) => acc + value, 0);
const WEIGHTS = Object.fromEntries(
  Object.entries(RAW_WEIGHTS).map(([key, value]) => [key, value / WEIGHT_SUM]),
);

const LOOKBACK_Z = 126;
const THRESHOLDS = { ease: 0.5, riskOff: -0.5 };
const KALMAN_R = 0.15;
const KALMAN_Q = 0.02;
const DELTA_WINDOWS = [7, 30, 90];
const DEFAULT_SPARK_POINTS = 90;

function hashStringToSeed(input = '') {
  let hash = 1779033703 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

function createPrng(seedString) {
  let seed = hashStringToSeed(seedString) || 1;
  return function prng() {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizePoint(point) {
  if (!point || typeof point !== 'object') return null;
  const rawDate = typeof point.date === 'string' ? point.date.slice(0, 10) : null;
  if (!rawDate || Number.isNaN(Date.parse(rawDate))) return null;
  const value = Number(point.value);
  if (!Number.isFinite(value)) return null;
  return { date: rawDate, value };
}

function sanitizeSeries(series) {
  if (!Array.isArray(series) || !series.length) return [];
  const seen = new Set();
  return series
    .map(normalizePoint)
    .filter((point) => point && !seen.has(point.date) && seen.add(point.date))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeSeriesResult(result, key) {
  if (Array.isArray(result)) {
    return {
      series: sanitizeSeries(result),
      placeholder: true,
      source: `mock:${key}`,
    };
  }
  if (result && typeof result === 'object') {
    const candidate =
      Array.isArray(result.series) || Array.isArray(result.data)
        ? result.series ?? result.data
        : Array.isArray(result.points)
        ? result.points
        : [];
    return {
      series: sanitizeSeries(candidate),
      placeholder: 'placeholder' in result ? Boolean(result.placeholder) : false,
      source: typeof result.source === 'string' ? result.source : null,
      meta: result.meta ?? null,
    };
  }
  return {
    series: [],
    placeholder: true,
    source: `mock:${key}`,
  };
}

function toMap(series) {
  const map = new Map();
  for (const point of series) {
    map.set(point.date, Number(point.value));
  }
  return map;
}

function intersectDates(inputs) {
  const maps = Object.values(inputs).map(toMap);
  if (!maps.length) return [];
  let intersection = new Set(maps[0].keys());
  for (let i = 1; i < maps.length; i += 1) {
    const next = maps[i];
    const nextSet = new Set(next.keys());
    intersection = new Set(
      Array.from(intersection).filter((date) => nextSet.has(date)),
    );
    if (!intersection.size) break;
  }
  return Array.from(intersection).sort();
}

function rollingZ(values, lookback) {
  const out = new Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    const start = Math.max(0, i - lookback + 1);
    const window = values.slice(start, i + 1);
    const mean = window.reduce((acc, value) => acc + value, 0) / window.length;
    const variance =
      window.reduce((acc, value) => acc + (value - mean) ** 2, 0) /
      Math.max(1, window.length - 1);
    const std = Math.sqrt(variance);
    out[i] = std > 0 ? (values[i] - mean) / std : 0;
  }
  return out;
}

function kalman1D(values, R = KALMAN_R, Q = KALMAN_Q) {
  if (!values.length) return [];
  const out = new Array(values.length);
  let estimate = values[0];
  let covariance = 1;
  for (let i = 0; i < values.length; i += 1) {
    const predictedEstimate = estimate;
    const predictedCovariance = covariance + Q;
    const kalmanGain = predictedCovariance / (predictedCovariance + R);
    estimate = predictedEstimate + kalmanGain * (values[i] - predictedEstimate);
    covariance = (1 - kalmanGain) * predictedCovariance;
    out[i] = estimate;
  }
  return out;
}

function classifyRegime(level) {
  if (level > THRESHOLDS.ease) return 'EASE';
  if (level < THRESHOLDS.riskOff) return 'RISK_OFF';
  return 'PLATEAU';
}

function mockLine(key, count, base = 0, volatility = 0.05) {
  const points = [];
  const start = new Date();
  start.setDate(start.getDate() - count);
  let value = base;
  const rng = createPrng(`line:${key}`);
  for (let i = 0; i < count; i += 1) {
    const date = new Date(start.getTime());
    date.setDate(start.getDate() + i);
    value += (rng() - 0.5) * 2 * volatility;
    points.push({
      date: date.toISOString().slice(0, 10),
      value: Number(value.toFixed(4)),
    });
  }
  return points;
}

function mockDelta(key, count, base = 0, volatility = 0.05) {
  const line = mockLine(`${key}:line`, count, base, volatility);
  const rng = createPrng(`delta:${key}`);
  return line.map((point) => ({
    ...point,
    value: Number(((rng() - 0.5) * 2 * volatility * 3).toFixed(4)),
  }));
}

async function fetchWALCL() {
  return {
    series: mockLine('walcl', 260, 6.6, 0.003),
    placeholder: true,
    source: 'mock:walcl',
  };
}

async function fetchDXYDelta20d() {
  return {
    series: mockDelta('dxyDelta20d', 260, 0, 0.05),
    placeholder: true,
    source: 'mock:dxy',
  };
}

async function fetchDGS10Delta20d() {
  return {
    series: mockDelta('dgs10Delta20d', 260, 0, 0.04),
    placeholder: true,
    source: 'mock:dgs10',
  };
}

async function fetchGlobalM2YoY() {
  return {
    series: mockLine('globalM2YoY', 260, 6.0, 0.02),
    placeholder: true,
    source: 'mock:globalM2',
  };
}

async function fetchStablecoinYoY() {
  return {
    series: mockLine('stablecoinYoY', 260, 18.0, 0.1),
    placeholder: true,
    source: 'mock:stablecoins',
  };
}

async function fetchCreditImpulse3m() {
  return {
    series: mockLine('creditImpulse3m', 260, 0.0, 0.08),
    placeholder: true,
    source: 'mock:creditImpulse',
  };
}

function computeDeltas(series, key, windows) {
  if (!Array.isArray(series) || series.length < 2) return {};
  const values = series.map((point) => {
    const candidate = Number(point?.[key] ?? point?.value);
    return Number.isFinite(candidate) ? candidate : null;
  });
  const out = {};
  const latest = values.length - 1;
  for (const window of windows) {
    if (!Number.isInteger(window) || window <= 0) continue;
    const compareIndex = latest - window;
    if (compareIndex < 0) continue;
    const current = values[latest];
    const compare = values[compareIndex];
    if (current == null || compare == null) continue;
    out[`d${window}`] = current - compare;
  }
  return out;
}

function computeBreakdown(zScores, index) {
  const breakdown = {};
  for (const [key, weight] of Object.entries(WEIGHTS)) {
    const zSeries = zScores[key];
    const z = Array.isArray(zSeries) ? Number(zSeries[index]) : null;
    const contribution = Number.isFinite(z) ? weight * z : null;
    breakdown[key] = {
      weight,
      z: Number.isFinite(z) ? z : null,
      contribution: Number.isFinite(contribution) ? contribution : null,
    };
  }
  return breakdown;
}

function buildSpark(series, key, limit = DEFAULT_SPARK_POINTS) {
  if (!Array.isArray(series) || !series.length) return [];
  const take = Math.min(Math.max(12, limit), series.length);
  const slice = series.slice(series.length - take);
  return slice
    .map((point) => {
      const value = Number(point?.[key] ?? point?.value);
      const ts = Date.parse(point?.date ?? '');
      if (!Number.isFinite(value) || Number.isNaN(ts)) return null;
      return { ts, value };
    })
    .filter(Boolean);
}

export async function buildLiquidityComposite() {
  const results = await Promise.all(
    [
      ['walcl', fetchWALCL()],
      ['dxyDelta20d', fetchDXYDelta20d()],
      ['dgs10Delta20d', fetchDGS10Delta20d()],
      ['globalM2YoY', fetchGlobalM2YoY()],
      ['stablecoinYoY', fetchStablecoinYoY()],
      ['creditImpulse3m', fetchCreditImpulse3m()],
    ].map(async ([key, promise]) => [key, normalizeSeriesResult(await promise, key)]),
  );

  const resolved = Object.fromEntries(results);
  const inputs = Object.fromEntries(
    Object.entries(resolved).map(([key, entry]) => [key, entry.series]),
  );
  const dates = intersectDates(inputs);

  const inputsMeta = Object.fromEntries(
    Object.entries(resolved).map(([key, entry]) => [
      key,
      {
        placeholder: entry.placeholder,
        source: entry.source,
        length: entry.series.length,
        meta: entry.meta ?? null,
      },
    ]),
  );

  if (!dates.length) {
    return {
      series: [],
      latest: null,
      weights: WEIGHTS,
      lookbackZ: LOOKBACK_Z,
      kalman: { R: KALMAN_R, Q: KALMAN_Q },
      thresholds: THRESHOLDS,
      placeholder: true,
      inputs: inputsMeta,
      deltas: { smoothed: {}, raw: {} },
      spark: [],
      breakdown: {},
      window: null,
    };
  }

  const mapped = Object.fromEntries(
    Object.entries(inputs).map(([key, series]) => [key, toMap(series)]),
  );

  const walcl = dates.map((date) => mapped.walcl.get(date));
  const dxyNeg = dates.map((date) => -mapped.dxyDelta20d.get(date));
  const dgs10Neg = dates.map((date) => -mapped.dgs10Delta20d.get(date));
  const m2YoY = dates.map((date) => mapped.globalM2YoY.get(date));
  const stable = dates.map((date) => mapped.stablecoinYoY.get(date));
  const credit = dates.map((date) => mapped.creditImpulse3m.get(date));

  const zScores = {
    walcl: rollingZ(walcl, LOOKBACK_Z),
    dxyDelta20d: rollingZ(dxyNeg, LOOKBACK_Z),
    dgs10Delta20d: rollingZ(dgs10Neg, LOOKBACK_Z),
    globalM2YoY: rollingZ(m2YoY, LOOKBACK_Z),
    stablecoinYoY: rollingZ(stable, LOOKBACK_Z),
    creditImpulse3m: rollingZ(credit, LOOKBACK_Z),
  };

  const levelRaw = dates.map(
    (_, index) =>
      WEIGHTS.walcl * zScores.walcl[index] +
      WEIGHTS.dxyDelta20d * zScores.dxyDelta20d[index] +
      WEIGHTS.dgs10Delta20d * zScores.dgs10Delta20d[index] +
      WEIGHTS.globalM2YoY * zScores.globalM2YoY[index] +
      WEIGHTS.stablecoinYoY * zScores.stablecoinYoY[index] +
      WEIGHTS.creditImpulse3m * zScores.creditImpulse3m[index],
  );

  const smoothed = kalman1D(levelRaw, KALMAN_R, KALMAN_Q);

  const series = dates.map((date, index) => ({
    date,
    levelRaw: levelRaw[index],
    level: smoothed[index],
    regime: classifyRegime(smoothed[index]),
  }));

  const latest = series.length ? series.at(-1) : null;
  const latestIndex = Math.max(0, series.length - 1);
  const breakdown = computeBreakdown(zScores, latestIndex);
  const deltas = {
    smoothed: computeDeltas(series, 'level', DELTA_WINDOWS),
    raw: computeDeltas(series, 'levelRaw', DELTA_WINDOWS),
  };
  const spark = buildSpark(series, 'level', DEFAULT_SPARK_POINTS);
  const window = {
    start: dates[0],
    end: dates[dates.length - 1],
    points: series.length,
  };

  const placeholder = Object.values(resolved).some((entry) => entry.placeholder);

  return {
    series,
    latest,
    weights: WEIGHTS,
    lookbackZ: LOOKBACK_Z,
    kalman: { R: KALMAN_R, Q: KALMAN_Q },
    thresholds: THRESHOLDS,
    placeholder,
    inputs: inputsMeta,
    breakdown,
    deltas,
    spark,
    window,
  };
}

export function describeCompositeConfig() {
  return {
    weights: WEIGHTS,
    lookbackZ: LOOKBACK_Z,
    thresholds: THRESHOLDS,
    kalman: { R: KALMAN_R, Q: KALMAN_Q },
    deltaWindows: DELTA_WINDOWS,
    sparkPoints: DEFAULT_SPARK_POINTS,
    inputs: [
      { key: 'walcl', sign: '+', description: 'Fed balance sheet (WALCL)' },
      { key: 'dxyDelta20d', sign: '-', description: '20-day Δ DXY' },
      { key: 'dgs10Delta20d', sign: '-', description: '20-day Δ 10Y yield (DGS10)' },
      { key: 'globalM2YoY', sign: '+', description: 'Global M2 YoY (smoothed)' },
      { key: 'stablecoinYoY', sign: '+', description: 'Stablecoin total cap YoY' },
      {
        key: 'creditImpulse3m',
        sign: '+',
        description: 'China + G4 credit impulse (3m Δ)',
      },
    ],
  };
}

export function buildPlaceholderSpark(days = 90) {
  const total = Math.max(30, Math.min(365, Math.floor(days)));
  const rng = createPrng(`placeholder:spark:${total}`);
  const startTs = Date.now() - (total - 1) * DAY_MS;
  let value = 0;
  const series = [];
  for (let i = 0; i < total; i += 1) {
    value += (rng() - 0.45) * 0.08;
    const ts = startTs + i * DAY_MS;
    series.push({
      ts,
      value: Number(value.toFixed(3)),
    });
  }
  return series;
}
