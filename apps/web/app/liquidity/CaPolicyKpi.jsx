'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFeedController, useFeedStatusEntry } from '../components/FeedStatusContext';
import { pushToast } from '../components/Toast';
import { isMockFeeds } from '../lib/env.js';
import PolicyLiveKpi from './PolicyLiveKpi';
import {
  determinePolicyStatus,
  buildPolicyChips,
  formatPolicyUpdatedLabel,
  formatPolicySourceLabel,
} from './policyHelpers';

export default function CaPolicyKpi() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const { refreshToken, autoMode } = useFeedController();
  const { markLive, markOffline } = useFeedStatusEntry('boc-policy');
  const mockFeeds = isMockFeeds;

  const load = useCallback(async () => {
    if (mockFeeds) {
      const now = new Date();
      const payload = {
        value: 5.0,
        delta: 0,
        as_of: now.toISOString().slice(0, 10),
        ts: now.toISOString(),
        source: 'mock-feed',
        stale: false,
      };
      setData(payload);
      setErr(null);
      markLive({
        value: payload.value,
        delta: payload.delta,
        asOf: payload.as_of,
        source: payload.source,
        stale: payload.stale,
      });
      return;
    }
    try {
      const response = await fetch('/api/boc/policy', { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok) throw new Error(json?.error || `HTTP ${response.status}`);
      setData(json);
      setErr(null);
      markLive({
        value: Number.isFinite(json?.value) ? Number(json.value) : null,
        delta: Number.isFinite(json?.delta) ? Number(json.delta) : null,
        asOf: json?.as_of ?? null,
        source: json?.source ?? 'bank-of-canada',
        stale: Boolean(json?.stale),
      });
    } catch (error) {
      const message = String(error?.message || error);
      setErr(message);
      setData(null);
      markOffline({ lastError: message });
      pushToast({
        kind: 'warning',
        title: 'BoC policy feed',
        body: message,
      });
    }
  }, [markLive, markOffline, mockFeeds]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (refreshToken === 0) return;
    load();
  }, [refreshToken, load]);

  useEffect(() => {
    if (!autoMode || mockFeeds) return undefined;
    const id = setInterval(load, 120_000);
    return () => clearInterval(id);
  }, [autoMode, load, mockFeeds]);

  const valueNumber = Number.isFinite(Number(data?.value)) ? Number(data.value) : null;
  const deltaNumber = Number.isFinite(Number(data?.delta)) ? Number(data.delta) : null;
  const status = determinePolicyStatus({ data, err });
  const chips = buildPolicyChips({ data, err });
  const updatedLabel = formatPolicyUpdatedLabel(data, err);
  const sourceLabel = formatPolicySourceLabel(data?.source);

  const timeframes = useMemo(() => {
    if (!Number.isFinite(valueNumber)) return null;
    const baseMetrics = {
      value: valueNumber,
      delta: deltaNumber,
      chips,
      source: sourceLabel,
      updatedLabel,
    };
    return [
      { value: '24h', label: '24h', metrics: baseMetrics },
      { value: '7d', label: '7d', metrics: baseMetrics },
      { value: '30d', label: '30d', metrics: baseMetrics },
    ];
  }, [valueNumber, deltaNumber, chips, sourceLabel, updatedLabel]);

  return (
    <PolicyLiveKpi
      label='BoC'
      descriptor='Policy Rate'
      status={status}
      value={valueNumber}
      delta={deltaNumber}
      chips={chips}
      source={sourceLabel}
      updatedLabel={updatedLabel}
      timeframes={timeframes ?? undefined}
      defaultTimeframe='30d'
    />
  );
}
