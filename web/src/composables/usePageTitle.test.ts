import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { useLang } from "@/composables/useLang";
import { setRouteTitle, usePageTitle } from "./usePageTitle";

describe("usePageTitle", () => {
  afterEach(async () => {
    await useLang().setLang("fr");
    setRouteTitle(undefined);
    await nextTick();
  });

  it("titre de la route, puis celui de la page tant qu'elle est affichée", async () => {
    setRouteTitle("collection-detail");
    await nextTick();
    expect(document.title).toBe("Collection · Collectionnard");

    const name = ref<string | undefined>(undefined);
    const Page = defineComponent({
      setup() {
        usePageTitle(() => name.value);
        return () => h("p");
      },
    });
    const w = mount(Page);
    await nextTick();
    expect(document.title).toBe("Collection · Collectionnard");
    name.value = "Mes mangas";
    await nextTick();
    expect(document.title).toBe("Mes mangas · Collectionnard");
    w.unmount();
    await nextTick();
    expect(document.title).toBe("Collection · Collectionnard");
  });

  it("suit la langue ; une route sans titre connu ne garde que le nom de l'application", async () => {
    setRouteTitle("collections");
    await useLang().setLang("en");
    await nextTick();
    expect(document.title).toBe("My collections · Collectionnard");
    setRouteTitle("inconnue");
    await nextTick();
    expect(document.title).toBe("Collectionnard");
  });
});
