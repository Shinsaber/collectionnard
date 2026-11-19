import { ref, watch } from "vue";

type Theme = "light" | "dark";

const STORAGE_KEY = "colec-theme";

function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    /* stockage indisponible */
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

const theme = ref<Theme>(getInitialTheme());

/** Barres claire et sombre de l'identité (`index.html`, `main.css`). */
const BAR_COLORS: Record<Theme, string> = { light: "#f7f8f5", dark: "#16212a" };

/**
 * Classe `dark`, et couleur de la barre du navigateur : celle du thème choisi, plus celle du système. Les deux balises
 * `theme-color` d'`index.html` (une par `prefers-color-scheme`) prennent la même valeur (audit U-058).
 */
function applyTheme(t: Theme) {
  document.documentElement.classList.toggle("dark", t === "dark");
  for (const meta of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  ))
    meta.content = BAR_COLORS[t];
}

// Apply on load
applyTheme(theme.value);

watch(theme, (t) => {
  applyTheme(t);
  try {
    localStorage.setItem(STORAGE_KEY, t);
  } catch {
    /* ignoré : le thème vaut pour la session */
  }
});

export function useTheme() {
  function toggle() {
    theme.value = theme.value === "dark" ? "light" : "dark";
  }

  return { theme, toggle };
}
