'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

function formatPercent(rawPct = 0) {
  const pct = Number(rawPct);
  if (!Number.isFinite(pct)) return '';
  const abs = Math.abs(pct);
  const decimals =
    abs >= 1
      ? 2
      : abs >= 0.1
      ? 3
      : abs >= 0.01
      ? 4
      : abs >= 0.001
      ? 5
      : 6;
  const formatted = abs.toFixed(decimals);
  const signed = pct > 0 ? `+${formatted}` : pct < 0 ? `-${formatted}` : formatted;
  return `${signed}%`;
}

function buildDelta(delta) {
  if (!delta || typeof delta !== 'object') return null;
  const sign =
    delta.sign ??
    (Number.isFinite(delta.pct) ? (delta.pct > 0 ? 'up' : delta.pct < 0 ? 'down' : 'flat') : 'flat');
  let text = '';
  if (typeof delta.text === 'string' && delta.text.trim()) {
    text = delta.text.trim();
  } else if (Number.isFinite(delta.pct)) {
    text = formatPercent(delta.pct);
  } else if (Number.isFinite(delta.value)) {
    const formatted = Number(delta.value).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    text = `${delta.value > 0 ? '+' : delta.value < 0 ? '-' : ''}${formatted}`;
  }
  if (!text) return null;
  return { sign, text };
}

function resolveValueText(raw) {
  if (raw == null) return '—';
  if (typeof raw === 'number') {
    return raw.toLocaleString(undefined, {
      minimumFractionDigits: Math.abs(raw) < 10 ? 2 : 0,
      maximumFractionDigits: 2,
    });
  }
  return String(raw);
}

export default function KPI({
  label,
  value,
  delta,
  hint,
  tickKey,
  timeframes,
  defaultTimeframe,
  onTimeframeChange,
}) {
  const hasTf = Array.isArray(timeframes) && timeframes.length > 0;
  const options = hasTf ? timeframes : [];
  const [activeTf, setActiveTf] = useState(
    () => defaultTimeframe ?? options?.[0]?.value ?? null,
  );
  const [flash, setFlash] = useState(false);
  const timerRef = useRef(null);

  const ignite = useCallback(() => {
    setFlash(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setFlash(false);
      timerRef.current = null;
    }, 260);
  }, []);

  useEffect(() => () => timerRef.current && clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (tickKey == null) return;
    ignite();
  }, [tickKey, ignite]);

  useEffect(() => {
    if (!hasTf) return;
    ignite();
  }, [activeTf, hasTf, ignite]);

  useEffect(() => {
    if (!hasTf) return;
    const exists = options.some((opt) => opt.value === activeTf);
    if (!exists && options[0]) {
      setActiveTf(options[0].value);
    }
  }, [options, activeTf, hasTf]);

  useEffect(() => {
    if (!hasTf || !defaultTimeframe) return;
    if (defaultTimeframe !== activeTf && options.some((opt) => opt.value === defaultTimeframe)) {
      setActiveTf(defaultTimeframe);
    }
  }, [defaultTimeframe, options, hasTf, activeTf]);

  const activeConfig = useMemo(() => {
    if (!hasTf) return null;
    return options.find((opt) => opt.value === activeTf) ?? options[0] ?? null;
  }, [options, activeTf, hasTf]);

  const metrics = useMemo(() => {
    if (!hasTf || !activeConfig) {
      return { value, delta, hint };
    }
    const { metrics: scoped, label: _label, value: _valueKey, ...rest } = activeConfig;
    return {
      value: scoped?.value ?? rest.valueDisplay ?? value,
      delta: scoped?.delta ?? rest.delta ?? delta,
      hint: scoped?.hint ?? rest.hint ?? hint,
    };
  }, [hasTf, activeConfig, value, delta, hint]);

  const displayValue = resolveValueText(metrics.value ?? value);
  const deltaMeta = buildDelta(metrics.delta ?? delta);
  const toneClass =
    deltaMeta?.sign === 'up'
      ? 'text-emerald-400'
      : deltaMeta?.sign === 'down'
      ? 'text-rose-400'
      : 'text-white/55';
  const arrow =
    deltaMeta?.sign === 'up' ? '▲' : deltaMeta?.sign === 'down' ? '▼' : '•';
  const finalHint = metrics.hint ?? hint;

  const handleSelect = (optionValue) => {
    setActiveTf(optionValue);
    onTimeframeChange?.(optionValue);
  };

  return (
    <div className={`kpi-shell${flash ? ' kpi-shell--flash' : ''}`}>
      <div className='kpi-head'>
        <span className='text-xs text-white/60'>{label}</span>
        {hasTf && (
          <div className='tf-switch'>
            {options.map((opt) => (
              <button
                key={opt.value}
                type='button'
                className={`tf-chip${opt.value === activeConfig?.value ? ' tf-chip--active' : ''}`}
                onClick={() => handleSelect(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className='mt-1 text-3xl font-semibold text-white tracking-tight'>{displayValue}</div>

      {deltaMeta && deltaMeta.text && (
        <div className={`mt-1 text-xs ${toneClass}`}>
          {arrow} {deltaMeta.text}
        </div>
      )}

      {finalHint && <div className='mt-2 text-xs text-white/40'>{finalHint}</div>}
    </div>
  );
}
