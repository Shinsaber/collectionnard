import { enableAutoUnmount, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import type { LegalDocument } from "@/api/types";
import { useLang } from "@/composables/useLang";
import { expectAccessible } from "../../../tests/a11y";
import LegalArticle from "./LegalArticle.vue";

const doc = (body: Record<string, string>): LegalDocument => ({
  kind: "terms",
  version: 2,
  body,
  requires_acceptance: true,
  published_at: "2026-11-20T10:00:00Z",
});

const mountWith = (d: LegalDocument) =>
  mount(LegalArticle, {
    props: { doc: d },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });

afterEach(async () => {
  await useLang().setLang("fr");
  await nextTick();
});

enableAutoUnmount(afterEach);

describe("LegalArticle", () => {
  it("rend la version, sa date et le texte avec ses titres", async () => {
    const wrapper = mountWith(
      doc({ fr: "# Objet\n\nUn service.", en: "# Purpose" }),
    );
    expect(wrapper.text()).toContain("Version 2, publiée le 20/11/2026");
    expect(wrapper.get("h2").text()).toBe("Objet");
    expect(wrapper.get(".legal-body").attributes("lang")).toBe("fr");
    expect(wrapper.find('[data-test="other-lang"]').exists()).toBe(false);
    await expectAccessible(wrapper, "LegalArticle");
  });

  it("suit la langue de l'interface, et dit quand le texte manque dans celle-ci", async () => {
    const wrapper = mountWith(doc({ fr: "# Objet", en: "# Purpose" }));
    await useLang().setLang("en");
    await nextTick();
    expect(wrapper.get("h2").text()).toBe("Purpose");

    await wrapper.setProps({ doc: doc({ fr: "# Objet" }) });
    expect(wrapper.get("h2").text()).toBe("Objet");
    expect(wrapper.get(".legal-body").attributes("lang")).toBe("fr");
    expect(wrapper.get('[data-test="other-lang"]').text()).toContain(
      "not translated yet",
    );
  });
});
