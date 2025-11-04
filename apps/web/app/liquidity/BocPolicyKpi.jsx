'use client';
import { useEffect, useState } from 'react';
import KPI from '../components/KPI';

export default function BocPolicyKpi() {
  const [val, setVal] = useState(null);
  const [date, setDate] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const r = await fetch('/api/boc/policy', { cache: 'no-store' });
        const j = await r.json();
        if (!r.ok) {
          throw new Error(j?.error || `HTTP ${r.status}`);
        }
        if (stop) return;
        setVal(j.value);
        setDate(j.date);
      } catch (e) {
        if (!stop) setErr(String(e?.message || e));
      }
    })();
    return () => {
      stop = true;
    };
  }, []);

  const pct = (n) => (typeof n === 'number' && Number.isFinite(n) ? `${n.toFixed(2)}%` : '…');
  const hint = err
    ? 'BoC feed unavailable'
    : date
    ? `As of ${date}`
    : 'Loading…';

  return (
    <KPI
      label='Canada Policy Rate'
      value={pct(val)}
      delta={null}
      hint={hint}
      tickKey={date || (err ? 'err' : 'loading')}
    />
  );
}
