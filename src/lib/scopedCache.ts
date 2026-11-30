export interface ScopedCacheState<T> {
  key: string;
  data: T | null;
  loading: boolean;
}

/**
 * Return cached state only when it belongs to the currently authenticated
 * user's cache key. A mismatch is treated as an empty loading state.
 */
export function visibleScopedCacheState<T>(
  state: ScopedCacheState<T>,
  currentKey: string,
): ScopedCacheState<T> {
  return state.key === currentKey
    ? state
    : { key: currentKey, data: null, loading: true };
}
