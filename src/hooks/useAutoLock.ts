import { useEffect, useRef } from "react";

/**
 * Locks the vault after `timeoutMs` of user inactivity by clearing the in-memory
 * vault key. Any pointer/keyboard/visibility activity resets the timer. Disabled
 * when `enabled` is false (e.g. no active session).
 */
export function useAutoLock(
  enabled: boolean,
  onLock: () => void,
  timeoutMs = 5 * 60 * 1000
): void {
  const onLockRef = useRef(onLock);
  onLockRef.current = onLock;

  useEffect(() => {
    if (!enabled) return;

    let timer = window.setTimeout(() => onLockRef.current(), timeoutMs);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => onLockRef.current(), timeoutMs);
    };

    const events = ["mousemove", "keydown", "pointerdown", "scroll", "touchstart"];
    events.forEach((evt) => window.addEventListener(evt, reset, { passive: true }));
    const onVisibility = () => {
      if (document.visibilityState === "visible") reset();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, reset));
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, timeoutMs]);
}
