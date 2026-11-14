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

function applyTheme(t: Theme) {
  document.documentElement.classList.toggle("dark", t === "dark");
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
