/** Tiny promise wrapper around chrome.storage (local by default) used by the buyer tools. */
type Area = 'local' | 'sync';

function area(a: Area) {
  const api = typeof chrome !== 'undefined' ? chrome.storage : undefined;
  return api ? api[a] : undefined;
}

export function kvGet<T extends Record<string, unknown>>(defaults: T, a: Area = 'local'): Promise<T> {
  return new Promise((resolve) => {
    const st = area(a);
    if (!st) {
      resolve(defaults);
      return;
    }
    st.get(defaults as any, (r) => resolve(r as T));
  });
}

export function kvSet(values: Record<string, unknown>, a: Area = 'local'): Promise<void> {
  return new Promise((resolve) => {
    const st = area(a);
    if (!st) {
      resolve();
      return;
    }
    st.set(values, () => resolve());
  });
}

export function kvOnChange(cb: (changes: Record<string, chrome.storage.StorageChange>, a: string) => void) {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => {};
  chrome.storage.onChanged.addListener(cb);
  return () => chrome.storage.onChanged.removeListener(cb);
}
