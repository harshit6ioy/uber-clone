"use client";

import { useEffect, useState } from "react";

/** Seconds left until `until`; calls onDone once at zero. */
export function useSecondsLeft(until: string | undefined, onDone?: () => void) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = until ? Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000)) : 0;
  useEffect(() => {
    if (until && left === 0) onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once when reaching zero
  }, [left === 0, until]);
  return left;
}
