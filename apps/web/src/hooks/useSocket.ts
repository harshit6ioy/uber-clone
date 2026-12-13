"use client";
import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";

/** Connects with a short-lived signed token and subscribes to events. Falls back silently if unavailable. */
export function useSocket(handlers: Record<string, (payload: any) => void>) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SOCKET_URL;
    if (!url) return;
    let socket: Socket | undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/realtime/token");
        const json = await res.json();
        if (cancelled || !json.success) return;
        socket = io(url, { auth: { token: json.data.token } });
        for (const ev of Object.keys(ref.current)) socket.on(ev, (p) => ref.current[ev]?.(p));
      } catch { /* polling fallback keeps the UI working */ }
    })();
    return () => { cancelled = true; socket?.disconnect(); };
  }, []);
}
