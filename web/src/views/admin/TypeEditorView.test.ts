import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { confirmMessage } from "../../../tests/messageBox";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { defineComponent } from "vue";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemTypeApi: api,
  relationTypeApi: {},
  collectionTypeApi: {},
  reviewTypeApi: { list: () => Promise.resolve({ data: [], total_pages: 1 }) },
  // Une erreur simulée porte sa forme décodée dans `api` (code renvoyé par le serveur).
  extractApiError: (e: unknown) =>
    (e as { api?: object }).api ?? { message: "" },
}));

import TypeEditorView from "./TypeEditorView.vue";

const volume = {
  id: "b15",
  name: "Volume",
  description: "Volume physique",
  attributes_schema: {
    type: "object",
    properties: { number: { type: "integer" } },
    "x-title": { fr: "Tome", en: "Volume" },
  },
};

async function mountEditor(id?: string, path = "/admin/item-types/b15") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/:any(.*)*",
        component: defineComponent({ template: "<div />" }),
      },
    ],
  });
  await router.push(path);
  const w = mount(TypeEditorView, {
    props: { kind: "item", id },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

function button(w: ReturnType<typeof mount>, text: string) {
  return w.findAll("button").find((b) => b.text() === text)!;
}

describe("TypeEditorView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
  });

  it("charge le type, signale les changements et enregistre la mise à jour", async () => {
    api.get.mockResolvedValue(volume);
    api.update.mockResolvedValue(volume);
    const { w, router } = await mountEditor("b15");
    await new Promise((r) => setTimeout(r));

    expect(api.get).toHaveBeenCalledWith("b15");
    expect(w.find("h1").text()).toBe("Tome");
    expect(w.text()).not.toContain("Modifications non enregistrées");

    const name = w.find('input[placeholder^="Ex."]');
    await name.setValue("Volume2");
    expect(w.text()).toContain("Modifications non enregistrées");

    const push = vi.spyOn(router, "push");
    await button(w, "Enregistrer").trigger("click");
    await flushPromises();
    const [id, payload] = api.update.mock.calls[0]!;
    expect(id).toBe("b15");
    expect(payload.name).toBe("Volume2");
    expect(payload.attributes_schema.properties).toHaveProperty("number");
    expect(push).toHaveBeenCalledWith({ path: "/admin/item-types", query: {} });
  });

  // Audit Q-056 : le formulaire vide du chargement comptait comme une modification.
  it("quitter pendant le chargement ne demande rien", async () => {
    let answer = (_: object) => {};
    api.get.mockReturnValue(new Promise((r) => (answer = r)));
    const { w, router } = await mountEditor("b15");
    await new Promise((r) => setTimeout(r));
    await router.push("/ailleurs");
    expect(confirmMessage()).toBeNull();
    expect(router.currentRoute.value.path).toBe("/ailleurs");

    answer(volume);
    await flushPromises();
    expect(w.find("h1").text()).toBe("Tome");
    await new Promise((r) => setTimeout(r));
    expect(w.text()).not.toContain("Modifications non enregistrées");
  });

  it("quitter après un chargement en échec ne demande rien", async () => {
    api.get.mockRejectedValue(new Error("réseau"));
    const { router } = await mountEditor("b15");
    await new Promise((r) => setTimeout(r));
    await router.push("/ailleurs");
    expect(confirmMessage()).toBeNull();
    expect(router.currentRoute.value.path).toBe("/ailleurs");
  });

  // Audit U-039 : un champ ajouté sans clé était écarté, sans marque « non enregistré » ni garde de sortie.
  it("un champ sans clé compte comme une modification et bloque l'enregistrement", async () => {
    api.get.mockResolvedValue(volume);
    const { w } = await mountEditor("b15");
    await new Promise((r) => setTimeout(r));
    await w
      .findAll("button")
      .find((b) => b.text().includes("Ajouter un champ"))!
      .trigger("click");
    expect(w.text()).toContain("Modifications non enregistrées");

    await button(w, "Enregistrer").trigger("click");
    await flushPromises();
    expect(api.update).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(
      "Un champ n'a pas de clé, ou partage la sienne",
    );
  });

  it("nouveau type : formulaire vide et création", async () => {
    api.create.mockResolvedValue(volume);
    const { w } = await mountEditor();
    expect(api.get).not.toHaveBeenCalled();
    expect(w.find("h1").text()).toBe("Nouveau type");
    await w.find('input[placeholder^="Ex."]').setValue("Comic");
    await button(w, "Créer").trigger("click");
    await flushPromises();
    expect(api.create.mock.calls[0]![0].name).toBe("Comic");
  });

  // Audit U-042 : un nom vide ou déjà pris n'était signalé que par un toast générique, sans désigner le champ.
  it("nom vide ou déjà pris : erreur sous le champ, focus dessus, sans toast", async () => {
    api.create.mockRejectedValue({
      api: { code: "conflict", message: "Conflit" },
    });
    const { w } = await mountEditor();
    const name = w.get<HTMLInputElement>('input[placeholder^="Ex."]');
    const described = () =>
      (name.attributes("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .join(" | ");
    await button(w, "Créer").trigger("click");
    await flushPromises();
    expect(api.create).not.toHaveBeenCalled();
    expect(name.attributes("aria-invalid")).toBe("true");
    expect(described()).toMatch(/^Ce champ est requis/);
    expect(document.activeElement).toBe(name.element);

    await name.setValue("Volume");
    expect(name.attributes("aria-invalid")).toBeUndefined();
    await button(w, "Créer").trigger("click");
    await flushPromises();
    expect(api.create).toHaveBeenCalledOnce();
    expect(described()).toMatch(/^Ce nom est déjà pris par un autre type\./);
    expect(document.activeElement).toBe(name.element);
    expect(document.querySelector(".el-message--error")).toBeNull();
    w.unmount();
  });

  // Audit U-027 : le formulaire s'ouvrait vide sur un type existant ; l'enregistrer aurait écrasé le type.
  it("un type qui ne se charge pas : l'échec est dit, sans formulaire, « Réessayer » recharge", async () => {
    api.get.mockResolvedValue(volume);
    api.get.mockRejectedValueOnce(new Error("réseau"));
    const { w } = await mountEditor("b15");
    expect(w.find("input").exists()).toBe(false);
    expect(button(w, "Enregistrer")).toBeUndefined();
    await expectLoadErrorThenRetry(document.body, "Nouveau type");
    expect(w.find("h1").text()).toBe("Tome");
  });
});

// Audit U-029 : l'éditeur ramenait toujours à la première page de la liste.
describe("TypeEditorView — retour à la liste", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    document.body.innerHTML = "";
  });

  it("ramène à la page d'où l'on vient, par le lien et après l'enregistrement", async () => {
    api.get.mockResolvedValue(volume);
    api.update.mockResolvedValue(volume);
    const { w, router } = await mountEditor(
      "b15",
      "/admin/item-types/b15?from=3",
    );
    await new Promise((r) => setTimeout(r));
    expect(w.find('a[href^="/admin/item-types"]').attributes("href")).toBe(
      "/admin/item-types?page=3",
    );
    await w.find('input[placeholder^="Ex."]').setValue("Volume2");
    const push = vi.spyOn(router, "push");
    await button(w, "Enregistrer").trigger("click");
    await flushPromises();
    expect(push).toHaveBeenCalledWith({
      path: "/admin/item-types",
      query: { page: "3" },
    });
    w.unmount();
  });
});
