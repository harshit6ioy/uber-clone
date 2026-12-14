import { getEnv } from "@/lib/env";
import type { ServerEventName, ServerEvents } from "@/lib/socket-events";

/**
 * Asks the Socket.IO server to broadcast an event. Called AFTER the DB write.
 * Never throws: the DB is the source of truth and clients also poll, so a
 * missed broadcast only delays an update. No-op until SOCKET_INTERNAL_URL is set.
 */
export async function emitToRooms<E extends ServerEventName>(
  roomList: string[],
  event: E,
  payload: ServerEvents[E],
): Promise<void> {
  const { SOCKET_INTERNAL_URL, SOCKET_INTERNAL_SECRET } = getEnv();
  if (!SOCKET_INTERNAL_URL || !SOCKET_INTERNAL_SECRET || roomList.length === 0) return;
  try {
    const res = await fetch(`${SOCKET_INTERNAL_URL.replace(/\/$/, "")}/internal/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": SOCKET_INTERNAL_SECRET },
      body: JSON.stringify({ rooms: roomList, event, payload }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) console.warn(`[realtime] emit ${event} failed: HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[realtime] emit ${event} failed:`, (err as Error).message);
  }
}
