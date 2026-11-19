// État d'une page reflété dans la requête de l'URL (audit U-029) : lu à la création, puis écrit par `router.replace` à
// chaque changement ; une valeur égale au défaut quitte la requête. Le retour depuis une fiche, un rechargement ou un
// lien partagé retrouvent ainsi onglet, page, recherche ou tri. Les écritures d'un même tour (une recherche et le
// retour en page 1) partent en un seul `replace`, sans s'écraser l'une l'autre.
import { nextTick, ref, watch, type Ref } from "vue";
import {
  useRoute,
  useRouter,
  type LocationQuery,
  type Router,
} from "vue-router";

/** Changements en attente, par routeur : clé → valeur, `null` pour la retirer. */
const pending = new WeakMap<
  Router,
  { path: string; changes: Record<string, string | null> }
>();

/** Valeur d'une clé de la requête ; un nombre attendu est un entier positif, sinon le défaut. */
export function readQuery<T extends string | number>(
  query: LocationQuery,
  key: string,
  fallback: T,
): T {
  const raw = query[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value == null || value === "") return fallback;
  if (typeof fallback === "number") {
    const n = Number(value);
    return (Number.isInteger(n) && n > 0 ? n : fallback) as T;
  }
  return value as T;
}

function write(
  router: Router,
  path: string,
  key: string,
  value: string | null,
) {
  let batch = pending.get(router);
  if (!batch) {
    const created = { path, changes: {} as Record<string, string | null> };
    batch = created;
    pending.set(router, created);
    void nextTick(() => {
      pending.delete(router);
      const current = router.currentRoute.value;
      // La page a changé entre-temps : sa requête n'est pas la nôtre.
      if (current.path !== created.path) return;
      const query = { ...current.query };
      for (const [k, v] of Object.entries(created.changes)) {
        if (v === null) delete query[k];
        else query[k] = v;
      }
      void router.replace({ query });
    });
  }
  batch.changes[key] = value;
}

/** Nombre (page), texte (recherche), ou valeurs nommées (`useQueryState<Tab>("tab", "relations")`). */
export function useQueryState(key: string, fallback: number): Ref<number>;
export function useQueryState(key: string, fallback: string): Ref<string>;
export function useQueryState<T extends string>(
  key: string,
  fallback: T,
): Ref<T>;
export function useQueryState<T extends string | number>(
  key: string,
  fallback: T,
): Ref<T> {
  const route = useRoute();
  const router = useRouter();
  const state = ref(readQuery(route.query, key, fallback)) as Ref<T>;
  // Retour arrière, lien suivi : l'URL fait foi.
  watch(
    () => route.query[key],
    () => (state.value = readQuery(route.query, key, fallback)),
  );
  watch(state, (value) => {
    if (value === readQuery(route.query, key, fallback)) return;
    write(
      router,
      route.path,
      key,
      value === fallback || value === "" ? null : String(value),
    );
  });
  return state;
}
