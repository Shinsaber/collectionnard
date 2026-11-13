import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import LinksField from "./LinksField.vue";

type Row = { label?: string; url?: string };

// ElInput pose l'`id` du champ natif au montage : un tour de rendu de plus.
async function mountField(modelValue: unknown) {
  const w = mount(LinksField, {
    props: { modelValue, id: "links", labelledby: "links-label" },
    global: { plugins: [ElementPlus] },
  });
  await nextTick();
  return w;
}
type Field = Awaited<ReturnType<typeof mountField>>;

const links: Row[] = [
  { label: "Site officiel", url: "https://www.amc.com/shows/breaking-bad" },
  { url: "https://fr.wikipedia.org/wiki/Breaking_Bad" },
];

const value = (w: Field, id: string) =>
  (w.find(`#${id}`).element as HTMLInputElement).value;

function button(w: Field, label: string) {
  const b = w.find(`button[aria-label="${label}"]`);
  if (!b.exists()) throw new Error(`no button « ${label} »`);
  return b;
}

describe("LinksField", () => {
  it("affiche une ligne libellé + adresse par lien", async () => {
    const w = await mountField(links);
    expect(w.findAll('[data-test="link-row"]')).toHaveLength(2);
    expect(value(w, "links-0-label")).toBe("Site officiel");
    expect(value(w, "links-1-label")).toBe("");
    expect(value(w, "links-1-url")).toBe(
      "https://fr.wikipedia.org/wiki/Breaking_Bad",
    );
  });

  it("n'affiche aucune ligne pour une valeur absente ou qui n'est pas une liste", async () => {
    const none = await mountField(undefined);
    expect(none.findAll('[data-test="link-row"]')).toHaveLength(0);
    const object = await mountField({ url: "https://example.org" });
    expect(object.findAll('[data-test="link-row"]')).toHaveLength(0);
  });

  it("ajoute une ligne vide à la suite des liens", async () => {
    const w = await mountField(links);
    await w
      .findAll("button")
      .find((b) => b.text() === "Ajouter un lien")!
      .trigger("click");
    expect(w.emitted("update:modelValue")).toEqual([[[...links, { url: "" }]]]);
  });

  it("modifie une adresse sans toucher à la liste reçue", async () => {
    const original = structuredClone(links);
    const w = await mountField(links);
    await w.find("#links-1-url").setValue("https://en.wikipedia.org/");
    expect(w.emitted("update:modelValue")).toEqual([
      [[links[0], { url: "https://en.wikipedia.org/" }]],
    ]);
    expect(links).toEqual(original);
  });

  it("retire la clé du libellé quand il est vidé", async () => {
    const w = await mountField(links);
    await w.find("#links-0-label").setValue("");
    const [[next]] = w.emitted("update:modelValue") as [[Row[]]];
    expect(next[0]).toEqual({ url: "https://www.amc.com/shows/breaking-bad" });
    expect("label" in next[0]!).toBe(false);
  });

  it("retire un lien, et envoie undefined plutôt qu'une liste vide quand il n'en reste plus", async () => {
    const w = await mountField(links);
    await button(w, "Retirer le lien 1").trigger("click");
    expect(w.emitted("update:modelValue")).toEqual([[[links[1]]]]);

    const single = await mountField([links[1]]);
    await button(single, "Retirer le lien 1").trigger("click");
    expect(single.emitted("update:modelValue")).toEqual([[undefined]]);
  });

  it("relaie la sortie d'un champ", async () => {
    const w = await mountField(links);
    await w.find("#links-0-url").trigger("blur");
    expect(w.emitted("blur")).toHaveLength(1);
  });
});
