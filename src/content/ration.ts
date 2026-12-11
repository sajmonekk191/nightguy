/** Books a turn at something costly and returns how long to wait for it: a few turns at once, then one per interval. */
export function createRation(atOnce: number, intervalMs: number): () => number {
  let bookedUntil = 0;
  return () => {
    const now = performance.now();
    bookedUntil = Math.max(bookedUntil, now) + intervalMs;
    return Math.max(0, bookedUntil - now - atOnce * intervalMs);
  };
}
