import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { useLang } from "@/composables/useLang";
import I18nTextField from "./I18nTextField.vue";

// ElInput pose l'`id` du champ natif au montage : un tour de rendu de plus.
async function mountField(modelValue: unknown) {
  const w = mount(I18nTextField, {
    props: { modelValue, id: "synopsis", label: "Synopsis" },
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
    useLang().setLang("fr");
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
    useLang().setLang("en");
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
});
