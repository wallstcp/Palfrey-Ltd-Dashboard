export function determinePolicyStatus({ data, err }) {
  if (err) return 'offline';
  if (!data) return 'pending';
  const source = String(data?.source ?? '');
  if (source.includes('placeholder')) return 'offline';
  if (source.includes('fallback')) return 'offline';
  if (source.includes('bootstrap')) return 'offline';
  if (source.includes('mock')) return 'mock';
  if (data?.stale) return 'stale';
  return 'live';
}

export function buildPolicyChips({ data, err }) {
  if (err) return [err];
  const chips = [];
  if (data?.as_of) chips.push(`As of ${formatPolicyAsOfDate(data.as_of)}`);
  if (data?.stale) chips.push('Stale cache');
  return chips;
}

export function formatPolicyUpdatedLabel(data, err) {
  if (err) return 'Offline';
  if (data?.ts) {
    const date = new Date(data.ts);
    if (!Number.isNaN(date.getTime())) {
      return `@ ${date.toLocaleTimeString('en-CA', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`;
    }
  }
  if (data?.as_of) {
    return `As of ${formatPolicyAsOfDate(data.as_of)}`;
  }
  return 'Awaiting feed';
}

export function formatPolicySourceLabel(source) {
  if (!source) return '';
  return String(source)
    .split('+')
    .map((part) => {
      switch (part) {
        case 'bank-of-canada':
          return 'Bank of Canada';
        case 'stale-cache':
          return 'Stale cache';
        case 'bootstrap':
          return 'Bootstrap';
        case 'placeholder':
          return 'Placeholder';
        case 'mock-feed':
          return 'Mock feed';
        case 'fallback':
          return 'Fallback';
        case 'fed':
          return 'Federal Reserve';
        case 'fred':
          return 'FRED';
        case 'fred-dfedtaru':
          return 'FRED · DFEDTARU';
        default:
          return part;
      }
    })
    .join(' · ');
}

export function formatPolicyAsOfDate(input) {
  if (!input) return '';
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return input;
  return date.toLocaleDateString('en-CA', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}
