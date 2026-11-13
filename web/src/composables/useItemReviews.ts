// Avis et actualités d'une fiche (views/ItemDetailView.vue, audit Q-014) : résumé des notes et avis du lecteur pour le
// premier bloc, nombre d'articles de l'onglet « Actualités ». Sans avis ouverts, la fiche reste utilisable : un échec
// ne se signale pas ici, l'onglet concerné le dit.
import { ref } from "vue";
import { articleApi, reviewApi } from "@/api/client";
import type { Review, ReviewSummary } from "@/api/types";

export function useItemReviews() {
  const summary = ref<ReviewSummary | null>(null);
  const mine = ref<Review | null>(null);
  const articleCount = ref(0);

  async function loadSummary(itemId: string) {
    try {
      summary.value = await reviewApi.summary(itemId);
      mine.value = summary.value.enabled ? await reviewApi.mine(itemId) : null;
    } catch {
      summary.value = null;
      mine.value = null;
    }
  }

  /** Articles publiés, et ceux du lecteur. */
  async function loadArticleCount(itemId: string) {
    try {
      articleCount.value = (
        await articleApi.list(itemId, { per_page: 1 })
      ).total;
    } catch {
      articleCount.value = 0;
    }
  }

  /** Les deux à la fois, sans attendre : la fiche s'affiche sans eux. */
  function load(itemId: string) {
    void loadSummary(itemId);
    void loadArticleCount(itemId);
  }

  return { summary, mine, articleCount, loadSummary, load };
}
