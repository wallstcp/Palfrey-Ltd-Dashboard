const DEFAULT_STALE_SUFFIX = '+stale-cache';

function appendSuffix(source, suffix) {
  if (typeof source !== 'string' || !source) return source;
  return source.includes(suffix) ? source : `${source}${suffix}`;
}

/**
 * Creates a simple in-memory snapshot cache with fresh/stale windows.
 *
 * @param {Object} options
 * @param {number} options.freshMs - Duration in ms for which entries are considered fresh.
 * @param {number} options.staleMs - Duration in ms for which entries can be served as stale.
 * @param {string} [options.staleSuffix] - Label appended to `source` when serving stale entries.
 */
export function createSnapshotCache({
  freshMs,
  staleMs,
  staleSuffix = DEFAULT_STALE_SUFFIX,
} = {}) {
  if (!Number.isFinite(freshMs) || freshMs <= 0) {
    throw new Error('createSnapshotCache: freshMs must be a positive number');
  }
  if (!Number.isFinite(staleMs) || staleMs <= freshMs) {
    throw new Error('createSnapshotCache: staleMs must be greater than freshMs');
  }

  /** @type {unknown} */
  let cachedSnapshot = null;
  let cachedAt = 0;

  function write(snapshot) {
    if (!snapshot) return null;
    cachedSnapshot = snapshot;
    cachedAt = Date.now();
    return snapshot;
  }

  function read({ allowStale = false } = {}) {
    if (!cachedSnapshot) return null;
    const age = Date.now() - cachedAt;

    if (age <= freshMs) {
      return {
        ...(typeof cachedSnapshot === 'object' && cachedSnapshot
          ? { ...cachedSnapshot }
          : { value: cachedSnapshot }),
        stale: false,
      };
    }

    if (allowStale && age <= staleMs) {
      const base =
        typeof cachedSnapshot === 'object' && cachedSnapshot
          ? { ...cachedSnapshot }
          : { value: cachedSnapshot };

      if (base.source) {
        base.source = appendSuffix(base.source, staleSuffix);
      }

      return {
        ...base,
        stale: true,
      };
    }

    if (age > staleMs) {
      cachedSnapshot = null;
      cachedAt = 0;
    }
    return null;
  }

  function clear() {
    cachedSnapshot = null;
    cachedAt = 0;
  }

  function getAge() {
    return cachedSnapshot ? Date.now() - cachedAt : Infinity;
  }

  return {
    write,
    read,
    clear,
    get age() {
      return getAge();
    },
    get hasValue() {
      return Boolean(cachedSnapshot);
    },
  };
}

