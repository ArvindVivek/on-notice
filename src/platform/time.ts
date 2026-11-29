/** The one clock app code reads, so tests can pin "now". Domain code takes times as arguments instead. */
let nowFn: () => Date = () => new Date();

export function setNow(fn: () => Date): void {
  nowFn = fn;
}

export function resetNow(): void {
  nowFn = () => new Date();
}

export function now(): Date {
  return nowFn();
}

export function nowIso(): string {
  return nowFn().toISOString();
}
