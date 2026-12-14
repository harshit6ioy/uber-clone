"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { apiFetch } from "@/lib/api-client";

// One Socket.IO connection per browser tab, shared by every component.
// If the socket server is down or not configured, everything still works
// through TanStack Query polling; sockets only make updates instant.

let socket: Socket | null = null;
let connecting: Promise<Socket | null> | null = null;

async function fetchToken(): Promise<string | null> {
  try {
    return (await apiFetch<{ token: string }>("/api/socket/token")).token;
  } catch {
    return null; // not configured or logged out: stay on polling
  }
}

async function getSocket(): Promise<Socket | null> {
  const url = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (!url) return null;
  if (socket) return socket;
  connecting ??= (async () => {
    const token = await fetchToken();
    if (!token) {
      connecting = null;
      return null;
    }
    const s = io(url, {
      // auth as a function: each reconnect asks for a fresh token (they expire after 1 h).
      auth: (cb) => {
        void fetchToken().then((t) => cb({ token: t ?? token }));
      },
      transports: ["websocket", "polling"],
      reconnectionDelayMax: 10_000,
    });
    socket = s;
    return s;
  })();
  return connecting;
}

/** Call on logout so the next user gets a new connection. */
export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  connecting = null;
}

export function useSocket() {
  const [s, setS] = useState<Socket | null>(socket);
  const [connected, setConnected] = useState(Boolean(socket?.connected));

  useEffect(() => {
    let cancelled = false;
    let current: Socket | null = null;
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    void getSocket().then((sock) => {
      if (cancelled || !sock) return;
      current = sock;
      setS(sock);
      setConnected(sock.connected);
      sock.on("connect", onConnect);
      sock.on("disconnect", onDisconnect);
    });
    return () => {
      cancelled = true;
      current?.off("connect", onConnect);
      current?.off("disconnect", onDisconnect);
    };
  }, []);

  return { socket: s, connected };
}

/** Subscribe to a server event while the component is mounted. */
export function useSocketEvent<T>(event: string, handler: (payload: T) => void) {
  const { socket: s } = useSocket();
  useEffect(() => {
    if (!s) return;
    s.on(event, handler);
    return () => {
      s.off(event, handler);
    };
  }, [s, event, handler]);
}
