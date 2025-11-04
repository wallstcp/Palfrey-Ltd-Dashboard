export function formatPercent(value) {
  if (!Number.isFinite(value)) return '--';
  const abs = Math.abs(value);
  const decimals =
    abs >= 10 ? 2 :
    abs >= 1 ? 2 :
    abs >= 0.1 ? 3 :
    abs >= 0.01 ? 4 :
    abs >= 0.001 ? 5 : 6;
  const fixed = abs.toFixed(decimals);
  const prefix = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${prefix}${fixed}%`;
}

export function formatTick(diff) {
  if (!Number.isFinite(diff)) return '--';
  const abs = Math.abs(diff);
  const minimumFractionDigits = abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  let maximumFractionDigits = abs >= 1000 ? 0 : abs >= 10 ? 2 : 4;
  if (maximumFractionDigits < minimumFractionDigits) {
    maximumFractionDigits = minimumFractionDigits;
  }
  const body = abs.toLocaleString(undefined, {
    minimumFractionDigits,
    maximumFractionDigits,
  });
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
  return `${sign}$${body}`;
}

export function formatPrice(value) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const minimumFractionDigits =
    abs >= 100_000 ? 0 :
    abs >= 10_000 ? 1 :
    abs >= 1_000 ? 2 :
    abs >= 100 ? 2 :
    3;
  const maximumFractionDigits =
    abs >= 100_000 ? 0 :
    abs >= 10_000 ? 1 :
    abs >= 1_000 ? 2 :
    abs >= 100 ? 3 :
    4;

  return `$${value.toLocaleString(undefined, {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
}
