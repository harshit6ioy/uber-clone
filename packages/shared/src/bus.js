import Redis from "ioredis";

const url = () => process.env.REDIS_URL ?? "redis://localhost:6379";
let pub;

/** Fire-and-forget publish. A Redis outage must never break an API request. */
export async function publish(channel, message) {
  try {
    if (!pub) {
      pub = new Redis(url(), { maxRetriesPerRequest: 2 });
      pub.on("error", () => {}); // attach ONCE (adding it on every publish leaks listeners)
    }
    await pub.publish(channel, JSON.stringify(message));
  } catch {
    /* best effort */
  }
}

export function subscribe(channel, handler) {
  const sub = new Redis(url());
  sub.on("error", (e) => console.error(`[redis:${channel}]`, e.message));
  sub.subscribe(channel).catch((e) => console.error(e));
  sub.on("message", (_c, raw) => {
    try {
      Promise.resolve(handler(JSON.parse(raw))).catch((e) => console.error(e));
    } catch (e) {
      console.error(e);
    }
  });
  return sub;
}

/** Push a websocket event to a room via the realtime service. */
export const emitRealtime = (room, event, payload) => publish("realtime", { room, event, payload });

/** Domain events between services (e.g. ride.completed). */
export const publishEvent = (type, data) => publish("events", { type, data });
