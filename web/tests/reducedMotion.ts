// « Réduire les animations » du système, réglé le temps d'un test (audit U-057). La doublure de `matchMedia` posée par
// setup.ts est remplacée, pas espionnée : restaurer un espion viderait la doublure pour les tests suivants.
import { REDUCED_MOTION_QUERY } from "@/composables/useMediaQuery";

/** Règle le système sur `reduce` ; la fonction rendue remet la doublure d'origine. */
export function setReducedMotion(reduce: boolean): () => void {
  const original = window.matchMedia;
  window.matchMedia = ((media: string) => ({
    matches: reduce && media === REDUCED_MOTION_QUERY,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}
