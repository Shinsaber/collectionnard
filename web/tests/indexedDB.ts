// IndexedDB réduite à ce que lib/offlineDb.ts emploie : un magasin clé → valeur (jsdom n'en a pas).

/** À poser par `vi.stubGlobal("indexedDB", …)` ; `data` est le contenu du magasin, que le test lit et prépare. */
export function fakeIndexedDB(data: Map<string, unknown>) {
  const request = (result: unknown) => {
    const req: { result: unknown; onsuccess?: () => void } = { result };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  const store = {
    get: (key: string) => request(data.get(key)),
    put: (value: unknown, key: string) => request(void data.set(key, value)),
    clear: () => request(data.clear()),
  };
  const db = { transaction: () => ({ objectStore: () => store }) };
  return { open: () => request(db) };
}
