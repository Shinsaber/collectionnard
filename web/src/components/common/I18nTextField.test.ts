import { enableAutoUnmount, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { useLang } from "@/composables/useLang";
import { expectAccessible } from "../../../tests/a11y";
import I18nTextField from "./I18nTextField.vue";
import TextScanButton from "./TextScanButton.vue";

enableAutoUnmount(afterEach);

// ElInput pose l'`id` du champ natif au montage : un tour de rendu de plus.
async function mountField(
  modelValue: unknown,
  props: Record<string, unknown> = {},
) {
  const w = mount(I18nTextField, {
    props: { modelValue, id: "synopsis", label: "Synopsis", ...props },
    attachTo: document.body,
    global: { plugins: [ElementPlus] },
  });
  await nextTick();
  return w;
}
type Field = Awaited<ReturnType<typeof mountField>>;

const tab = (w: Field, l: string) => w.find(`#synopsis-tab-${l}`);
const panel = (w: Field, l: string) => w.find(`#synopsis-panel-${l}`);

describe("I18nTextField", () => {
  afterEach(async () => {
    await useLang().setLang("fr");
    await nextTick();
  });

  it("montre une seule langue à la fois, celle de l'interface d'abord", async () => {
    const w = await mountField({ fr: "Un chimiste", en: "" });
    expect(tab(w, "fr").attributes("aria-selected")).toBe("true");
    expect(tab(w, "en").attributes("aria-selected")).toBe("false");
    expect(panel(w, "fr").isVisible()).toBe(true);
    expect(panel(w, "en").isVisible()).toBe(false);
    // ● langue renseignée, ○ langue vide ; l'état est dit en toutes lettres aux lecteurs d'écran, et l'onglet fait
    // 44 px au toucher (audit U-009).
    expect(tab(w, "fr").text()).toBe("● fr renseigné");
    expect(tab(w, "en").text()).toBe("○ en vide");
    expect(tab(w, "fr").find('[aria-hidden="true"]').text()).toBe("●");
    expect(tab(w, "fr").classes()).toContain("pointer-coarse:h-11");
    expect((w.find("#synopsis-fr").element as HTMLTextAreaElement).value).toBe(
      "Un chimiste",
    );
  });

  it("suit la langue de l'interface tant qu'aucun onglet n'a été choisi", async () => {
    await useLang().setLang("en");
    await nextTick();
    const w = await mountField({});
    expect(panel(w, "en").isVisible()).toBe(true);
    expect(panel(w, "fr").isVisible()).toBe(false);
  });

  it("change de langue au clic sur un onglet", async () => {
    const w = await mountField({ fr: "Un chimiste" });
    await tab(w, "en").trigger("click");
    expect(tab(w, "en").attributes("aria-selected")).toBe("true");
    expect(panel(w, "en").isVisible()).toBe(true);
    expect(panel(w, "fr").isVisible()).toBe(false);
  });

  it("émet l'objet complet : les autres langues, même hors registre, sont conservées", async () => {
    const w = await mountField({ fr: "Un chimiste", de: "Ein Chemiker" });
    await tab(w, "en").trigger("click");
    await w.find("#synopsis-en").setValue("A chemist");
    expect(w.emitted("update:modelValue")).toEqual([
      [{ fr: "Un chimiste", de: "Ein Chemiker", en: "A chemist" }],
    ]);
  });

  it("retire une langue vidée ; sans aucune langue, la valeur redevient absente", async () => {
    const w = await mountField({ fr: "Un chimiste", en: "A chemist" });
    await w.find("#synopsis-fr").setValue("");
    expect(w.emitted("update:modelValue")).toEqual([[{ en: "A chemist" }]]);
    const alone = await mountField({ fr: "Un chimiste" });
    await alone.find("#synopsis-fr").setValue("");
    expect(alone.emitted("update:modelValue")).toEqual([[undefined]]);
  });

  it("ignore une valeur qui n'est pas un objet par langue", async () => {
    const w = await mountField(["pas", "un", "objet"]);
    expect(tab(w, "fr").text()).toBe("○ fr vide");
    await w.find("#synopsis-fr").setValue("Un chimiste");
    expect(w.emitted("update:modelValue")).toEqual([[{ fr: "Un chimiste" }]]);
  });

  it("relaie la sortie du champ (validation du formulaire parent)", async () => {
    const w = await mountField({});
    await w.find("#synopsis-fr").trigger("blur");
    expect(w.emitted("blur")).toHaveLength(1);
  });

  // Lot M6 : lecture d'un texte imprimé dans la langue de l'onglet.
  describe("lecture de texte", () => {
    const scan = (w: Field) => w.findComponent(TextScanButton);

    it("lit dans la langue de l'onglet, avec le texte déjà saisi", async () => {
      const w = await mountField(
        { fr: "Un chimiste" },
        { publisherField: "Quatrième de couverture" },
      );
      expect(scan(w).props()).toMatchObject({
        label: "Synopsis",
        lang: "fr",
        current: "Un chimiste",
        publisherField: "Quatrième de couverture",
      });
      expect(
        w.find('[data-test="text-scan-button"]').attributes("aria-label"),
      ).toBe("Lire un texte : Synopsis (FR)");
      await tab(w, "en").trigger("click");
      expect(scan(w).props()).toMatchObject({ lang: "en", current: "" });
      await expectAccessible(w, "I18nTextField");
    });

    it("remplace ou complète le texte de l'onglet, sans toucher aux autres langues", async () => {
      const w = await mountField({ fr: "Un chimiste", en: "A chemist" });
      scan(w).vm.$emit("insert", "Lu.", "replace");
      scan(w).vm.$emit("insert", "Lu.", "append");
      expect(w.emitted("update:modelValue")).toEqual([
        [{ fr: "Lu.", en: "A chemist" }],
        [{ fr: "Un chimiste\n\nLu.", en: "A chemist" }],
      ]);
    });

    it("envoie au champ du texte d'un éditeur avec la langue de l'onglet", async () => {
      const w = await mountField({});
      await tab(w, "en").trigger("click");
      scan(w).vm.$emit("to-publisher", "Publisher's text");
      expect(w.emitted("to-publisher")).toEqual([["en", "Publisher's text"]]);
      expect(w.emitted("update:modelValue")).toBeUndefined();
    });
  });
});
