/** True when at least `intervalMs` passed since `lastAt` (pure, unit tested). */
export function shouldSend(lastAt: number | null, now: number, intervalMs: number): boolean {
  return lastAt === null || now - lastAt >= intervalMs;
}
