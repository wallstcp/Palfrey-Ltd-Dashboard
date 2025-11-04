'use client';

import { useEthLive } from './EthLiveContext.js';
import { createRangeContext } from './createRangeContext.js';

export const ETH_FRAMES = [
  { value: '24h', label: '24h', days: 1 },
  { value: '7d', label: '7d', days: 7 },
  { value: '30d', label: '30d', days: 30 },
];

const { Provider: EthRangeProvider, useRange: useEthRange } = createRangeContext({
  symbol: 'ETH',
  frames: ETH_FRAMES,
  useLiveHook: useEthLive,
  tickerEventName: 'eth:ticker24',
  spotEndpoint: '/api/eth',
  ohlcEndpoint: '/api/eth/ohlc',
  defaultSource: 'coingecko',
  deltaToastMessage: 'ETH delta refresh failed — retrying',
  frameToastMessage: 'ETH historical frame unavailable — using last price',
});

export { EthRangeProvider, useEthRange };
