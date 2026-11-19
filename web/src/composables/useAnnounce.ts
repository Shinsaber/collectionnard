import { nextTick, readonly, ref } from "vue";

/** Dernière annonce, lue par `common/AnnounceRegion` (présente dans les deux coquilles). */
const message = ref("");

/**
 * Annonces aux lecteurs d'écran (audit U-028) : une région `role="status"` toujours présente, que `announce`
 * remplit après une recherche, un filtrage ou un import. Vidée puis remplie au tour suivant : la même phrase deux
 * fois de suite est annoncée deux fois.
 */
export function useAnnounce() {
  function announce(text: string) {
    message.value = "";
    void nextTick(() => (message.value = text));
  }
  return { message: readonly(message), announce };
}
