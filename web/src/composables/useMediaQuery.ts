import { onBeforeUnmount, readonly, ref, type Ref } from "vue";

/** Points de rupture de la coquille (alignés sur Tailwind : md 768, lg 1024, xl 1280). */
export const MOBILE_QUERY = "(max-width: 767.98px)";
export const WIDE_QUERY = "(min-width: 1280px)";
/** Écran tactile (téléphone, tablette) : appareil photo proposé dans la galerie. */
export const COARSE_POINTER_QUERY = "(pointer: coarse)";

/**
 * Suit une media query CSS. Réservé aux cas où le rendu change de composant (panneau ↔
 * feuille, pagination compacte) ; pour une simple mise en page, préférer les classes Tailwind.
 */
export function useMediaQuery(query: string): Readonly<Ref<boolean>> {
  const mql =
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia(query)
      : null;
  const matches = ref(mql?.matches ?? false);
  if (mql) {
    const onChange = (e: MediaQueryListEvent) => {
      matches.value = e.matches;
    };
    mql.addEventListener("change", onChange);
    onBeforeUnmount(() => mql.removeEventListener("change", onChange));
  }
  return readonly(matches);
}

/** « Réduire les animations » du système (audit U-057). */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Le système demande de réduire les animations : défilement direct, graphiques sans animation. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.(REDUCED_MOTION_QUERY).matches
  );
}
