import { computed, ref, watch } from "vue";
import {
  DEFAULT_LANG,
  LANGS,
  LANG_NAMES,
  elementLocales,
  i18n,
  isLang,
  loadLang,
  matchLang,
  type Lang,
} from "@/i18n";
import { readStored, writeStored } from "@/lib/storage";
import { useNotify } from "./useNotify";

/** Langue mémorisée, sinon celle du navigateur si supportée, sinon la langue par défaut. */
function getInitialLang(): Lang {
  const stored = readStored("lang");
  if (isLang(stored)) return stored;
  if (typeof navigator !== "undefined") {
    const prefs = navigator.languages?.length
      ? navigator.languages
      : [navigator.language];
    const found = matchLang(prefs.filter(Boolean));
    if (found) return found;
  }
  return DEFAULT_LANG;
}

// Langue de l'application (interface vue-i18n, Element Plus, x-labels, objets i18n) —
// partagée par toute l'app. Elle ne change qu'une fois le catalogue de la nouvelle langue chargé
// (audit Q-032) : jamais un écran à moitié traduit.
const lang = ref<Lang>(DEFAULT_LANG);

function apply(l: Lang) {
  i18n.global.locale.value = l;
  if (typeof document !== "undefined") document.documentElement.lang = l;
}
apply(lang.value);

watch(lang, (l) => {
  apply(l);
  writeStored("lang", l);
});

const elementLocale = computed(() => elementLocales[lang.value]);

/** Dernière langue demandée : quand deux choix se croisent, le dernier l'emporte. */
let wanted: Lang = lang.value;

async function show(l: Lang): Promise<void> {
  wanted = l;
  try {
    await loadLang(l);
  } catch (e) {
    if (wanted === l) useNotify().notifyError(e);
    return;
  }
  if (wanted === l) lang.value = l;
}

/** Langue de départ prête (catalogue chargé) : `main.ts` l'attend avant de monter l'application. */
export const langReady: Promise<void> = show(getInitialLang());

export function useLang() {
  /** Change de langue une fois son catalogue chargé ; garde la langue affichée et le dit en cas d'échec. */
  function setLang(l: Lang): Promise<void> {
    return show(l);
  }
  /** Passe à la langue suivante du registre (bascule fr ↔ en tant qu'il n'y en a que deux). */
  function toggle(): Promise<void> {
    const i = LANGS.indexOf(wanted);
    return show(LANGS[(i + 1) % LANGS.length]!);
  }
  return {
    lang,
    setLang,
    toggle,
    langs: LANGS,
    langNames: LANG_NAMES,
    elementLocale,
  };
}
