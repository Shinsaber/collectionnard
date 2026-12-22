import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { useLang } from "@/composables/useLang";
import { useTheme } from "@/composables/useTheme";
import ThemeToggle from "./ThemeToggle.vue";

const { theme } = useTheme();
const isDark = () => document.documentElement.classList.contains("dark");

enableAutoUnmount(afterEach);

describe("ThemeToggle", () => {
  beforeEach(async () => {
    theme.value = "light";
    await nextTick();
    document.documentElement.classList.remove("dark");
    localStorage.removeItem("colec-theme");
  });
  afterEach(async () => {
    await useLang().setLang("fr");
    theme.value = "light";
    await nextTick();
  });

  it("en thème clair, propose le mode sombre", () => {
    const w = mount(ThemeToggle);
    const btn = w.find('[data-test="theme-toggle"]');
    expect(btn.attributes("aria-label")).toBe("Mode sombre");
    expect(btn.attributes("title")).toBe("Mode sombre");
    expect(btn.find("i").classes()).toContain("pi-moon");
  });

  it("bascule html.dark à chaque clic et mémorise le choix", async () => {
    const w = mount(ThemeToggle);
    const btn = w.find('[data-test="theme-toggle"]');
    await btn.trigger("click");
    await nextTick();
    expect(isDark()).toBe(true);
    expect(localStorage.getItem("colec-theme")).toBe("dark");
    expect(btn.attributes("aria-label")).toBe("Mode clair");
    expect(btn.find("i").classes()).toContain("pi-sun");

    await btn.trigger("click");
    await nextTick();
    expect(isDark()).toBe(false);
    expect(localStorage.getItem("colec-theme")).toBe("light");
    expect(btn.attributes("aria-label")).toBe("Mode sombre");
  });

  it("suit un thème changé ailleurs (carte utilisateur) et la langue", async () => {
    const w = mount(ThemeToggle);
    theme.value = "dark";
    await nextTick();
    expect(isDark()).toBe(true);
    expect(w.find("button").attributes("aria-label")).toBe("Mode clair");
    await useLang().setLang("en");
    await nextTick();
    expect(w.find("button").attributes("aria-label")).toBe("Light mode");
  });
});
