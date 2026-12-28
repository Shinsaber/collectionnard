import { ref, type Ref } from "vue";
import type { PaginationParams, PaginatedResponse } from "@/api/types";
import { useLatest } from "./useLatest";

/**
 * `page` : page tenue dans l'adresse (`useQueryState`, audit C-035). La vue la surveille et recharge ; une page
 * dépassée, vidée par un retrait ou venue d'un vieux lien, est ramenée à la dernière.
 */
export function usePagination<T>(
  fetchFn: (
    params: PaginationParams & Record<string, unknown>,
  ) => Promise<PaginatedResponse<T>>,
  options: { page?: Ref<number> } = {},
) {
  const data: Ref<T[]> = ref([]);
  const total = ref(0);
  const page = options.page ?? ref(1);
  const perPage = ref(20);
  const totalPages = ref(0);
  const loading = ref(false);
  const begin = useLatest();

  /**
   * Lit la page courante. Vrai si elle est affichée ; faux si une demande plus récente est partie entre-temps : ni la
   * réponse ni l'échec de celle-ci ne comptent plus (audit Q-040). Faux aussi si la page de l'adresse est dépassée :
   * la bonne se charge à sa suite. Lève l'échec de la dernière.
   */
  async function load(extra: Record<string, unknown> = {}): Promise<boolean> {
    const isLast = begin();
    const asked = page.value;
    loading.value = true;
    try {
      const res = await fetchFn({
        page: asked,
        per_page: perPage.value,
        ...extra,
      });
      if (!isLast()) return false;
      data.value = res.data ?? [];
      total.value = res.total ?? 0;
      totalPages.value = res.total_pages ?? 0;
      if (options.page && asked > 1 && data.value.length === 0) {
        if (page.value === asked)
          page.value = Math.max(1, Math.min(totalPages.value, asked - 1));
        return false;
      }
      return true;
    } catch (e) {
      if (isLast()) throw e;
      return false;
    } finally {
      if (isLast()) loading.value = false;
    }
  }

  /** Page 1-based (ElPagination `@current-change`). */
  function goToPage(p: number) {
    page.value = p;
  }

  return {
    data,
    total,
    page,
    perPage,
    totalPages,
    loading,
    load,
    goToPage,
  };
}
