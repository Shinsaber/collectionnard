// Chargement d'un bloc, d'un onglet ou d'un dialogue : occupé jusqu'au premier résultat, puis l'échec, que l'appelant
// montre à la place du contenu par `LoadError` (audit U-027). `load` ne lève jamais.
import { ref } from "vue";
import { useLatest } from "./useLatest";

/**
 * `fetchData` rend de préférence la fonction qui écrit ce qu'il a lu : elle n'est appelée que si aucun chargement plus
 * récent n'est parti, donc la réponse la plus lente n'écrase pas la bonne (audit Q-040). C'est obligatoire dès que la
 * demande dépend d'un paramètre, d'une page ou d'une prop. `usePagination` s'en charge pour sa liste, d'où le booléen.
 *
 * `idle` : rien n'est attendu avant le premier `load`. `onFail` : ce qui se vide quand le chargement échoue.
 */
export function useLoad<A extends unknown[] = []>(
  fetchData: (...args: A) => Promise<void | boolean | (() => unknown)>,
  options: { idle?: boolean; onFail?: () => void } = {},
) {
  const loading = ref(!options.idle);
  const error = ref<unknown>(null);
  const begin = useLatest();

  /** Vrai si le résultat est affiché ; faux après un échec, ou si un chargement plus récent est parti. */
  async function load(...args: A): Promise<boolean> {
    const isLast = begin();
    loading.value = true;
    error.value = null;
    try {
      const write = await fetchData(...args);
      if (isLast() && typeof write === "function") await write();
      return isLast();
    } catch (e) {
      if (isLast()) {
        options.onFail?.();
        error.value = e;
      }
      return false;
    } finally {
      if (isLast()) loading.value = false;
    }
  }

  /** Abandonne le chargement en cours, et oublie l'échec du dernier. */
  function cancel() {
    begin();
    loading.value = false;
    error.value = null;
  }

  return { loading, error, load, cancel };
}
