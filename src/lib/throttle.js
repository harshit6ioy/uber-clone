/** True when at least `intervalMs` passed since `lastAt` (pure, unit tested). */
export function shouldSend(lastAt, now, intervalMs) {
  return lastAt === null || now - lastAt >= intervalMs;
}
