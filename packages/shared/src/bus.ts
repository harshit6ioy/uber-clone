import Redis from "ioredis";

const url = () => process.env.REDIS_URL ?? "redis://localhost:6379";
let pub: Redis | undefined;

/** Fire-and-forget publish. A Redis outage must never break an API request. */
export async function publish(channel: string, message: unknown) {
  try {
    pub ??= new Redis(url(), { maxRetriesPerRequest: 2 });
    pub.on("error", () => {});
    await pub.publish(channel, JSON.stringify(message));
  } catch { /* best effort */ }
}

export function subscribe(channel: string, handler: (msg: any) => void | Promise<void>) {
  const sub = new Redis(url());
  sub.on("error", (e) => console.error(`[redis:${channel}]`, e.message));
  sub.subscribe(channel).catch((e) => console.error(e));
  sub.on("message", (_c, raw) => {
    try { Promise.resolve(handler(JSON.parse(raw))).catch((e) => console.error(e)); } catch (e) { console.error(e); }
  });
  return sub;
}

/** Push a websocket event to a room via the realtime service. */
export const emitRealtime = (room: string, event: string, payload: unknown) =>
  publish("realtime", { room, event, payload });

/** Domain events between services (e.g. ride.completed). */
export const publishEvent = (type: string, data: unknown) => publish("events", { type, data });
