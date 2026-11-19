import { onBeforeUnmount, ref, watch, watchEffect } from "vue";
import { i18n } from "@/i18n";

const APP = "Collectionnard";
/** Titre de la route (`layout.titles.<nom>`), posé par le routeur à chaque page (audit U-026). */
const routeKey = ref("");
/** Titre propre à la page une fois ses données chargées (fiche, collection, profil) ; il passe devant. */
const pageTitle = ref<string | null>(null);

// Suit aussi la langue : `t` lit la locale courante.
watchEffect(() => {
  const name =
    pageTitle.value ?? (routeKey.value ? i18n.global.t(routeKey.value) : "");
  if (typeof document !== "undefined")
    document.title = name ? `${name} · ${APP}` : APP;
});

/** Appelé par le routeur après chaque navigation : titre de la route, plus de titre propre. */
export function setRouteTitle(name: string | symbol | null | undefined) {
  const key = typeof name === "string" ? `layout.titles.${name}` : "";
  routeKey.value = key && i18n.global.te(key) ? key : "";
  pageTitle.value = null;
}

/** Titre propre à une page (« Breaking Bad · Collectionnard ») tant qu'elle est affichée. */
export function usePageTitle(title: () => string | null | undefined) {
  watch(title, (v) => (pageTitle.value = v || null), { immediate: true });
  onBeforeUnmount(() => (pageTitle.value = null));
}
