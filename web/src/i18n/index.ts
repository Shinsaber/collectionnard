// Instance vue-i18n (Composition API) : catalogues de l'interface et locales Element Plus.
// Dans un composant : `const { t } = useI18n()` ; ailleurs (composables, stores) : `i18n.global.t`.
// Ajouter une langue : `langs.ts`, puis une entrée dans `catalogs` et `elementLocales` ci-dessous.
import { createI18n } from "vue-i18n";
import type { Language } from "element-plus/es/locale";
import elEn from "element-plus/es/locale/lang/en";
import elFr from "element-plus/es/locale/lang/fr";
import fr, { type Messages } from "./locales/fr";
import { DEFAULT_LANG, type Lang } from "./langs";

export * from "./langs";
export type { Messages };

/**
 * Catalogue de chaque langue. Le français, langue de repli, est dans le chargement initial ; les autres arrivent à
 * la demande (`loadLang`), chacune dans son propre fichier (audit Q-032 : ≈ 26 KiB gzip de moins au démarrage).
 */
const catalogs: Record<Lang, () => Promise<Messages>> = {
  fr: () => Promise.resolve(fr),
  en: () => import("./locales/en").then((m) => m.default),
};

/**
 * Libellés internes d'Element Plus (pagination, sélecteurs, boîtes de dialogue…). Gardés dans le chargement
 * initial : Element Plus embarque déjà l'anglais, sa langue par défaut.
 */
export const elementLocales: Record<Lang, Language> = { fr: elFr, en: elEn };

export const i18n = createI18n<[Messages], Lang, false>({
  legacy: false,
  locale: DEFAULT_LANG,
  fallbackLocale: DEFAULT_LANG,
  messages: { [DEFAULT_LANG]: fr } as Record<Lang, Messages>,
  // Une clé manquante s'affiche telle quelle (et avertit en dev) : pas de bruit en test.
  missingWarn: import.meta.env.DEV,
  fallbackWarn: false,
});

const loading = new Map<Lang, Promise<void>>();

/**
 * Charge le catalogue d'une langue, une fois. Un échec (réseau coupé avant que le service worker ait la copie) se
 * retente au prochain appel.
 */
export function loadLang(lang: Lang): Promise<void> {
  let pending = loading.get(lang);
  if (!pending) {
    pending = catalogs[lang]().then((messages) => {
      i18n.global.setLocaleMessage(lang, messages);
    });
    pending.catch(() => loading.delete(lang));
    loading.set(lang, pending);
  }
  return pending;
}
