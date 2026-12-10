// What the Music tab was showing, kept while its tab is hidden. Deck mounts only the tab in view,
// so switching away unmounts this screen and coming back would reset every useState to its start.
// Memory only: a fresh start (or a plugin reload) opens as before.
import { useCallback, useState, type SetStateAction } from "react";

const kept = new Map<string, unknown>();

/** Scroll offsets, by a key naming the list. */
export const scrolls = new Map<string, number>();

/** Whether `key` has been set since Deck started. */
export const isKept = (key: string) => kept.has(key);

/** useState whose value outlives the component: every set is remembered under `key`, and a
 *  remount starts from the last one. Only sets are remembered, never the initial value, so a
 *  load that had not finished before an unmount still runs on the next mount. */
export function useKept<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial));
  // The Map is written here rather than in a state updater: React drops an updater queued in the
  // render that unmounts the component (Discover's "Download selected" clears its ticks as it
  // switches to Downloads), and the Map would keep the old value.
  const set = useCallback((next: SetStateAction<T>) => {
    const prev = kept.has(key) ? (kept.get(key) as T) : initial;
    const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
    kept.set(key, v);
    setValue(v);
  }, [key]);
  return [value, set] as const;
}
