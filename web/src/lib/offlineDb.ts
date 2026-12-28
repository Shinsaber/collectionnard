// Stockage hors ligne (lot E5) : une base IndexedDB « colec-offline » à un magasin clé → valeur.
// Clés : « snapshot » (copie des collections, GET /me/offline) et « covers » (index des
// couvertures gardées, lot E5d). Les fichiers des couvertures vivent dans Cache Storage.
// Toutes les fonctions échouent sans bruit si IndexedDB est indisponible (navigation privée…) :
// le mode hors ligne n'est alors simplement pas proposé. Noms de la base et du cache : registre `lib/storage.ts`.
import { ref } from "vue";
import { sessionAccount } from "@/api/session";
import { STORAGE } from "@/lib/storage";

const DB_NAME = STORAGE.offlineDb.key;
const STORE = "kv";
/** Cache Storage des vignettes de couvertures (lot E5d). */
export const COVERS_CACHE = STORAGE.offlineCovers.key;

/** Avance à chaque effacement : une écriture préparée avant ne se fait plus (`offlineGuard`), la mémoire suit. */
export const offlineGeneration = ref(0);

/**
 * À prendre avant de préparer une écriture, et à redemander juste avant de la faire : faux dès que la copie a été
 * effacée, ou que la session de l'appareil a changé, dans cet onglet ou un autre (audit S-038).
 */
export function offlineGuard(): () => boolean {
  const generation = offlineGeneration.value;
  const account = sessionAccount();
  return () =>
    account !== null &&
    generation === offlineGeneration.value &&
    account === sessionAccount();
}

let opening: Promise<IDBDatabase> | null = null;

/** Sans demande du membre, la base n'est pas créée pour être lue ou vidée (audit C-029). */
async function exists(): Promise<boolean> {
  if (opening || typeof indexedDB === "undefined" || !indexedDB.databases)
    return true;
  const all = await indexedDB.databases().catch(() => null);
  return !all || all.some((d) => d.name === DB_NAME);
}

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e: unknown) => {
    opening = null; // nouvel essai au prochain appel
    throw e;
  });
  return opening;
}

function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      }),
  );
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  if (!(await exists())) return undefined;
  return run<T | undefined>("readonly", (s) => s.get(key));
}

export function idbSet(key: string, value: unknown): Promise<void> {
  return run<void>("readwrite", (s) => s.put(value, key));
}

/** Efface toutes les données hors ligne (fin de session, réglage coupé, « Vider ») : base et couvertures. */
export async function clearOfflineData(): Promise<void> {
  offlineGeneration.value++;
  if (await exists())
    await run<void>("readwrite", (s) => s.clear()).catch(() => undefined);
  if (typeof caches !== "undefined") {
    await caches.delete(COVERS_CACHE).catch(() => false);
  }
}
