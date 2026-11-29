/**
 * Key-value storage adapter (Forge KVS in production, test/fakes/kvs.ts in tests).
 * On Notice keys start with `dz:` (settings, the sweep rate limit, the eval job id).
 */
export interface KvsClient {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

let client: KvsClient | null = null;

export function setKvsClient(c: KvsClient): void {
  client = c;
}

export function kvs(): KvsClient {
  if (!client) throw new Error('kvs adapter used before setKvsClient()');
  return client;
}
