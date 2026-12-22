import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

// Chaque test prend une instance neuve de vue-i18n et de useLang (`vi.resetModules`) : celle de
// tests/setup.ts a déjà chargé toutes les langues, pour les tests de montage.
async function fresh() {
  const i18n = await import("@/i18n");
  const lang = await import("./useLang");
  return { ...i18n, ...lang };
}

const errorMessage = vi.hoisted(() => vi.fn());
vi.mock("element-plus", async (importOriginal) => ({
  ...(await importOriginal<typeof import("element-plus")>()),
  ElMessage: errorMessage,
}));

describe("useLang", () => {
  beforeEach(() => {
    vi.resetModules();
    errorMessage.mockReset();
    localStorage.setItem("colec-lang", "fr");
  });
  afterEach(() => {
    vi.doUnmock("@/i18n/locales/en");
    localStorage.setItem("colec-lang", "fr");
  });

  // Audit Q-032 : seul le français, langue de repli, est dans le chargement initial.
  it("charge le catalogue d'une autre langue à la demande, puis l'affiche", async () => {
    const { i18n, useLang } = await fresh();
    expect(i18n.global.availableLocales).toEqual(["fr"]);
    const { lang, setLang } = useLang();

    const shown = setLang("en");
    // Rien ne change avant que le catalogue soit là : pas d'écran à moitié traduit.
    expect(lang.value).toBe("fr");
    await shown;
    await nextTick();

    expect(lang.value).toBe("en");
    expect(i18n.global.locale.value).toBe("en");
    expect(i18n.global.t("common.save")).toBe("Save");
    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem("colec-lang")).toBe("en");
  });

  it("ouvre l'application dans la langue mémorisée, catalogue chargé", async () => {
    localStorage.setItem("colec-lang", "en");
    const { i18n, useLang, langReady } = await fresh();
    await langReady;
    expect(useLang().lang.value).toBe("en");
    expect(i18n.global.t("common.save")).toBe("Save");
  });

  it("garde le dernier choix quand deux changements se croisent", async () => {
    const { useLang } = await fresh();
    const { lang, setLang } = useLang();
    const first = setLang("en");
    const second = setLang("fr");
    await Promise.all([first, second]);
    expect(lang.value).toBe("fr");
  });

  it("garde la langue affichée et le dit quand le catalogue ne se charge pas", async () => {
    vi.doMock("@/i18n/locales/en", () => {
      throw new Error("hors ligne");
    });
    const { i18n, useLang } = await fresh();
    const { lang, setLang } = useLang();
    await setLang("en");
    expect(lang.value).toBe("fr");
    expect(i18n.global.locale.value).toBe("fr");
    expect(errorMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "error" }),
    );
  });

  it("passe à la langue suivante du registre", async () => {
    const { useLang } = await fresh();
    const { lang, toggle } = useLang();
    await toggle();
    expect(lang.value).toBe("en");
  });
});
