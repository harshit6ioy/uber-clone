"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { apiFetch } from "@/lib/api-client";

// One Socket.IO connection per browser tab, shared by every component.
// If the socket server is down or not configured, everything still works
// through TanStack Query polling; sockets only make updates instant.

// Module-level variables = shared by every component in this tab.
let socket: Socket | null = null;
// While the first connection is being set up, other callers wait on this same
// promise instead of opening a second connection.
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
    const newSocket = io(url, {
      // auth as a function: each reconnect asks for a fresh token (they expire after 1 h).
      auth: (cb) => {
        void fetchToken().then((t) => cb({ token: t ?? token }));
      },
      transports: ["websocket", "polling"],
      reconnectionDelayMax: 10_000,
    });
    socket = newSocket;
    return newSocket;
  })();
  return connecting;
}

/** Call on logout so the next user gets a new connection. */
export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  connecting = null;
}

/** Gives a component the shared socket (or null while connecting / if disabled). */
export function useSocket() {
  const [sharedSocket, setSharedSocket] = useState<Socket | null>(socket);
  const [connected, setConnected] = useState(Boolean(socket?.connected));

  useEffect(() => {
    let cancelled = false;
    let current: Socket | null = null;
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    void getSocket().then((sock) => {
      if (cancelled || !sock) return;
      current = sock;
      setSharedSocket(sock);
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

  return { socket: sharedSocket, connected };
}

/** Subscribe to a server event while the component is mounted. */
export function useSocketEvent<T>(event: string, handler: (payload: T) => void) {
  const { socket: sharedSocket } = useSocket();
  useEffect(() => {
    if (!sharedSocket) return;
    sharedSocket.on(event, handler);
    // Cleanup: stop listening when the component unmounts or the handler changes.
    return () => {
      sharedSocket.off(event, handler);
    };
  }, [sharedSocket, event, handler]);
}
