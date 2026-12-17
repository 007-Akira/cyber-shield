import { useEffect, useRef, useState, useCallback } from "react";
export function usePoll<T>(
  load: () => Promise<T>,
  keys: unknown[] = [],
  interval = 4000,
) {
  const [data, setData] = useState<T>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const loader = useRef(load);
  loader.current = load;
  const refresh = useCallback(async () => {
    try {
      const value = await loader.current();
      setData(value);
      setError("");
      return value;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    let stopped = false,
      timer: ReturnType<typeof setTimeout>,
      failures = 0;
    setLoading(true);
    setData(undefined);
    const tick = async () => {
      if (stopped || document.hidden) return;
      try {
        const value = await loader.current();
        if (!stopped) {
          setData(value);
          setError("");
          failures = 0;
        }
      } catch (e) {
        if (!stopped) {
          setError((e as Error).message);
          failures++;
        }
      } finally {
        if (!stopped) {
          setLoading(false);
          timer = setTimeout(tick, Math.min(interval * 2 ** failures, 60000));
        }
      }
    };
    const visible = () => {
      clearTimeout(timer);
      if (!document.hidden) void tick();
    };
    void tick();
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
    // Callers supply stable primitive query keys.
  }, [...keys, interval]);
  return { data, error, loading, refresh };
}
