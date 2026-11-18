import { useEffect, useRef } from "preact/hooks";

/**
 * Listens on the window for the life of the component, bound once.
 * Each event reaches the newest `on`, given on every render, so a key pressed right after a change never acts on the state before it.
 */
export function useListen<K extends keyof WindowEventMap>(
  name: K,
  on: (e: WindowEventMap[K]) => void,
): void {
  const now = useRef(on);
  now.current = on;
  useEffect(() => {
    const fn = (e: WindowEventMap[K]) => now.current(e);
    window.addEventListener(name, fn);
    return () => window.removeEventListener(name, fn);
  }, [name]);
}
