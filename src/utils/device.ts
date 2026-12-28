const LARGE_WINDOW_MIN_SIDE = 600;

export function isLargeWindow({ width, height }: { width: number; height: number }): boolean {
  return Math.min(width, height) >= LARGE_WINDOW_MIN_SIDE;
}
