/** In-memory KVS fake. Values are deep-copied so tests catch accidental shared mutation. */
import type { KvsClient } from '../../src/platform/kvs';

export interface FakeKvs extends KvsClient {
  store: Map<string, unknown>;
}

export function createFakeKvs(): FakeKvs {
  const store = new Map<string, unknown>();
  return {
    store,
    async get<T>(key: string) {
      return store.has(key) ? (structuredClone(store.get(key)) as T) : undefined;
    },
    async set(key, value) {
      store.set(key, structuredClone(value));
    },
    async delete(key) {
      store.delete(key);
    },
  };
}
