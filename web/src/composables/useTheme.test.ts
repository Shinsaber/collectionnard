import { nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Lot E (audit 2026-11-11) : le thème lisait et écrivait localStorage sans garde. Stockage refusé (cookies
// bloqués, navigation privée stricte) : l'import du module levait, l'application ne démarrait pas ; quota
// dépassé : la bascule changeait le libellé sans poser `html.dark`.

/** Module neuf : le thème initial se lit à l'import. */
async function freshTheme() {
  vi.resetModules();
  return (await import("./useTheme")).useTheme();
}

describe("useTheme", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("reprend le thème gardé et garde le nouveau à la bascule", async () => {
    localStorage.setItem("colec-theme", "dark");
    const { theme, toggle } = await freshTheme();
    expect(theme.value).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    toggle();
    await nextTick();
    expect(localStorage.getItem("colec-theme")).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("démarre sans stockage lisible, sur le thème du système", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("refusé", "SecurityError");
    });
    const { theme } = await freshTheme();
    expect(theme.value).toBe("light");
  });

  it("bascule même quand le stockage refuse d'écrire", async () => {
    const { theme, toggle } = await freshTheme();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("plein", "QuotaExceededError");
    });
    toggle();
    await nextTick();
    expect(theme.value).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
