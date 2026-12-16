/** Port of tftimer-mobile/lib/domain/time.dart (parseServerTime, formatClock, elapsed). */

/** Parses `"YYYY-MM-DD HH:MM:SS"` as device-local time. */
export function parseServerTime(s: string): Date {
  return new Date(s.trim().replace(" ", "T"));
}

/** `hh:mm:ss`; negative durations render as `00:00:00`. */
export function formatClock(ms: number): string {
  const total = ms < 0 ? 0 : Math.floor(ms / 1000);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${two(Math.floor(total / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

/** Milliseconds from a server start time until `now`. */
export function elapsedMs(startedAt: string, now: Date): number {
  return now.getTime() - parseServerTime(startedAt).getTime();
}
