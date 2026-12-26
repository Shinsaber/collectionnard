// Chargement d'un bloc, d'un onglet ou d'un dialogue : occupé jusqu'au premier résultat, puis l'échec, que l'appelant
// montre à la place du contenu par `LoadError` (audit U-027). `load` ne lève jamais.
import { ref } from "vue";

export function useLoad<A extends unknown[] = []>(
  fetchData: (...args: A) => Promise<void>,
) {
  const loading = ref(true);
  const error = ref<unknown>(null);

  async function load(...args: A): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      await fetchData(...args);
    } catch (e) {
      error.value = e;
    } finally {
      loading.value = false;
    }
  }

  return { loading, error, load };
}
