// Avis et actualités d'une fiche (views/ItemDetailView.vue, audit Q-014) : résumé des notes et avis du lecteur pour le
// premier bloc, nombre d'articles de l'onglet « Actualités ». Sans avis ouverts, la fiche reste utilisable : un échec
// ne se signale pas ici, l'onglet concerné le dit.
import { ref } from "vue";
import { articleApi, reviewApi } from "@/api/client";
import type { Review, ReviewSummary } from "@/api/types";
import { useLatest } from "./useLatest";

export function useItemReviews() {
  const summary = ref<ReviewSummary | null>(null);
  const mine = ref<Review | null>(null);
  const articleCount = ref(0);

  // La réponse d'une fiche quittée n'écrit rien sur la suivante (audit Q-040).
  const beginSummary = useLatest();
  const beginCount = useLatest();

  async function loadSummary(itemId: string) {
    const isLast = beginSummary();
    try {
      const read = await reviewApi.summary(itemId);
      if (!isLast()) return;
      summary.value = read;
      const own = read.enabled ? await reviewApi.mine(itemId) : null;
      if (isLast()) mine.value = own;
    } catch {
      if (!isLast()) return;
      summary.value = null;
      mine.value = null;
    }
  }

  /** Articles publiés, et ceux du lecteur. */
  async function loadArticleCount(itemId: string) {
    const isLast = beginCount();
    const count = await articleApi.list(itemId, { per_page: 1 }).then(
      (res) => res.total,
      () => 0,
    );
    if (isLast()) articleCount.value = count;
  }

  /** Les deux à la fois, sans attendre : la fiche s'affiche sans eux. */
  function load(itemId: string) {
    void loadSummary(itemId);
    void loadArticleCount(itemId);
  }

  return { summary, mine, articleCount, loadSummary, load };
}
