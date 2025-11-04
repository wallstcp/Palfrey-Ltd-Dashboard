'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useEffect,
  useState,
} from 'react';

const DEFAULT_STATUSES = {
  'liquidity-composite': {
    id: 'liquidity-composite',
    label: 'Liquidity Composite',
    live: false,
    value: null,
  },
  'global-m2': { id: 'global-m2', label: 'Global M2', live: false, value: null },
  'fed-policy': { id: 'fed-policy', label: 'Fed Funds', live: false, value: null },
  'boc-policy': { id: 'boc-policy', label: 'BoC Policy', live: false, value: null },
  'boc-balance-sheet': {
    id: 'boc-balance-sheet',
    label: 'BoC Balance Sheet',
    live: false,
    value: null,
  },
  'canada-10y': {
    id: 'canada-10y',
    label: 'Canada 10Y',
    live: false,
    value: null,
  },
  'cad-usd': { id: 'cad-usd', label: 'CAD/USD', live: false, value: null },
  'btc-live': { id: 'btc-live', label: 'BTC Spot', live: false, value: null },
  'eth-live': { id: 'eth-live', label: 'ETH Spot', live: false, value: null },
  'sol-live': { id: 'sol-live', label: 'SOL Spot', live: false, value: null },
  ticker: { id: 'ticker', label: 'Global Ticker', live: false },
  alerts: { id: 'alerts', label: 'Alerts', live: false },
};

const FeedStatusContext = createContext({
  statuses: DEFAULT_STATUSES,
  refreshToken: 0,
  refreshing: false,
  autoMode: true,
  lastManualRefresh: null,
  triggerRefresh: () => {},
  toggleAuto: () => {},
  setAutoMode: () => {},
  updateStatus: () => {},
  markLive: () => {},
  markOffline: () => {},
});

export function FeedStatusProvider({ children }) {
  const [statuses, setStatuses] = useState(DEFAULT_STATUSES);
  const [refreshToken, setRefreshToken] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [lastManualRefresh, setLastManualRefresh] = useState(null);
  const refreshTimerRef = useRef(null);

  const updateStatus = useCallback((id, patch = {}) => {
    setStatuses((prev) => {
      const current = prev[id] ?? { id, live: false };
      const next = { ...current, ...patch };
      const keys = new Set([...Object.keys(current), ...Object.keys(next)]);
      let changed = false;
      for (const key of keys) {
        if (!Object.is(current[key], next[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      return {
        ...prev,
        [id]: next,
      };
    });
  }, []);

  const markLive = useCallback(
    (id, patch = {}) => {
      const timestamp = patch.updatedAt ?? new Date().toISOString();
      updateStatus(id, {
        live: true,
        lastError: null,
        ...patch,
        updatedAt: timestamp,
        lastUpdated: timestamp,
      });
    },
    [updateStatus],
  );

  const markOffline = useCallback(
    (id, patch = {}) => {
      const timestamp = patch.updatedAt ?? new Date().toISOString();
      updateStatus(id, {
        live: false,
        ...patch,
        updatedAt: timestamp,
        lastUpdated: timestamp,
      });
    },
    [updateStatus],
  );

  const triggerRefresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
    setRefreshing(true);
    setLastManualRefresh(Date.now());
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      setRefreshing(false);
      refreshTimerRef.current = null;
    }, 1200);
  }, []);

  const toggleAuto = useCallback(() => {
    setAutoMode((prev) => !prev);
  }, []);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, []);

  const value = useMemo(
    () => ({
      statuses,
      refreshToken,
      refreshing,
      autoMode,
      lastManualRefresh,
      triggerRefresh,
      toggleAuto,
      setAutoMode,
      updateStatus,
      markLive,
      markOffline,
    }),
    [
      statuses,
      refreshToken,
      refreshing,
      autoMode,
      lastManualRefresh,
      triggerRefresh,
      toggleAuto,
      updateStatus,
      markLive,
      markOffline,
    ],
  );

  return (
    <FeedStatusContext.Provider value={value}>{children}</FeedStatusContext.Provider>
  );
}

export function useFeedController() {
  return useContext(FeedStatusContext);
}

export function useFeedStatus(id) {
  const ctx = useFeedController();
  return ctx?.statuses?.[id] ?? { id, live: false };
}

export function useFeedStatusEntry(id) {
  const ctx = useFeedController();
  const status = ctx?.statuses?.[id] ?? { id, live: false };
  const markLive = useCallback(
    (patch) => ctx?.markLive?.(id, patch),
    [ctx?.markLive, id],
  );
  const markOffline = useCallback(
    (patch) => ctx?.markOffline?.(id, patch),
    [ctx?.markOffline, id],
  );
  return { status, markLive, markOffline };
}
