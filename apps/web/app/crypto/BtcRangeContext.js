'use client';

import { useBtcLive } from './BtcLiveContext';
import { createRangeContext } from './createRangeContext.js';

export const BTC_FRAMES = [
  { value: '24h', label: '24h', days: 1 },
  { value: '7d', label: '7d', days: 7 },
  { value: '30d', label: '30d', days: 30 },
];

const { Provider: BtcRangeProvider, useRange: useBtcRange } = createRangeContext({
  symbol: 'BTC',
  frames: BTC_FRAMES,
  useLiveHook: useBtcLive,
  tickerEventName: 'btc:ticker24',
  spotEndpoint: '/api/btc',
  ohlcEndpoint: '/api/btc/ohlc',
  defaultSource: 'coingecko',
  deltaToastMessage: 'BTC delta refresh failed — retrying',
  frameToastMessage: 'BTC historical frame unavailable — using last price',
});

export { BtcRangeProvider, useBtcRange };
