'use client';

import { useSolLive } from './SolLiveContext.js';
import { createRangeContext } from './createRangeContext.js';

export const SOL_FRAMES = [
  { value: '24h', label: '24h', days: 1 },
  { value: '7d', label: '7d', days: 7 },
  { value: '30d', label: '30d', days: 30 },
];

const { Provider: SolRangeProvider, useRange: useSolRange } = createRangeContext({
  symbol: 'SOL',
  frames: SOL_FRAMES,
  useLiveHook: useSolLive,
  tickerEventName: 'sol:ticker24',
  spotEndpoint: '/api/sol',
  ohlcEndpoint: '/api/sol/ohlc',
  defaultSource: 'coingecko',
  deltaToastMessage: 'SOL delta refresh failed — retrying',
  frameToastMessage: 'SOL historical frame unavailable — using last price',
});

export { SolRangeProvider, useSolRange };
