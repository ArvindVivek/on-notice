/**
 * Who and where. `siteId()` keys per-site rows (eval runs, rate limits). The acting
 * person's accountId always comes from the invocation context passed to a resolver
 * or Rovo handler (never from action inputs, CLAUDE.md gotcha), so it is not here.
 */
let siteIdFn: (() => string) | null = null;

export function setSiteIdProvider(fn: () => string): void {
  siteIdFn = fn;
}

export function siteId(): string {
  if (!siteIdFn) throw new Error('context adapter used before setSiteIdProvider()');
  return siteIdFn();
}

/** The actor recorded in dz_audit for changes the app makes on its own. */
export const APP_ACTOR = 'on-notice';
