/** Push an event to the Socket.IO server (server -> server). Failures never break the API. */
export async function emit(room: string, event: string, payload: unknown) {
  const url = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (!url) return;
  try {
    await fetch(`${url}/internal/emit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": process.env.SOCKET_INTERNAL_SECRET ?? "",
      },
      body: JSON.stringify({ room, event, payload }),
      signal: AbortSignal.timeout(2000),
    });
  } catch { /* realtime is best-effort; clients also poll */ }
}
