import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElOption } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Item, ItemType } from "@/api/types";
import ItemEditDialog from "./ItemEditDialog.vue";

const api = vi.hoisted(() => ({
  duplicates: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  propose: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: {
    duplicates: api.duplicates,
    update: api.update,
    create: api.create,
  },
  proposalApi: { create: api.propose },
  uploadApi: { upload: api.upload },
  // Une erreur simulée porte sa forme décodée dans `api` (champs en erreur renvoyés par le serveur).
  extractApiError: (e: unknown) =>
    (e as { api?: object }).api ?? { message: "" },
}));

const item = {
  id: "i1",
  item_type_id: "t1",
  attributes: { title: "Tome 1", isbn: "978" },
  tags: [{ id: "g", name: "manga" }],
  item_type: {
    id: "t1",
    name: "Volume",
    attributes_schema: {
      type: "object",
      "x-label": "{title}",
      properties: {
        title: { type: "string" },
        isbn: { type: "string", "x-identifier": true },
      },
    },
  },
} as unknown as Item;

const illustrated = {
  id: "t2",
  name: "Book",
  attributes_schema: {
    type: "object",
    "x-label": "{title}",
    properties: {
      title: { type: "string" },
      images: {
        type: "object",
        "x-widget": "image-gallery",
        "x-image-categories": { cover: { ratio: "2/3" } },
      },
    },
  },
} as unknown as ItemType;

async function mountDialog(propose: boolean) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(ItemEditDialog, {
    props: { visible: false, item, itemTypes: [], propose },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

async function edit(title: string) {
  const input =
    document.querySelector<HTMLInputElement>(
      "input[id$='title']:not(#proposal-title)",
    ) ??
    [...document.querySelectorAll<HTMLInputElement>(".el-dialog input")].find(
      (i) => i.value === "Tome 1",
    )!;
  input.value = title;
  input.dispatchEvent(new Event("input"));
  await flushPromises();
}

const save = async () => {
  document.querySelector<HTMLElement>('[data-test="item-save"]')!.click();
  await flushPromises();
};

describe("ItemEditDialog", () => {
  // Audit U-017 : « Créer » pendant l'envoi d'une image créait la fiche sans elle.
  it("garde « Créer » désactivé tant qu'une image s'envoie", async () => {
    let uploaded!: (r: { url: string }) => void;
    api.upload.mockReturnValue(new Promise((r) => (uploaded = r)));
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const w = mount(ItemEditDialog, {
      props: { visible: false, item: null, itemTypes: [illustrated] },
      global: { plugins: [ElementPlus, router] },
      attachTo: document.body,
    });
    await w.setProps({ visible: true });
    await flushPromises();
    await w.findComponent(ElOption).trigger("click");
    await flushPromises();

    const create = () =>
      document.querySelector<HTMLButtonElement>('[data-test="item-save"]')!;
    expect(create().disabled).toBe(false);
    const input = document.querySelector<HTMLInputElement>(
      '.el-dialog input[type="file"]:not([capture])',
    )!;
    Object.defineProperty(input, "files", {
      value: [new File(["x"], "cover.png", { type: "image/png" })],
    });
    input.dispatchEvent(new Event("change"));
    await flushPromises();
    expect(api.upload).toHaveBeenCalledOnce();
    expect(create().disabled).toBe(true);
    expect(
      document.querySelector('.el-dialog [role="status"]')?.textContent,
    ).toContain("Envoi de l'image");

    uploaded({ url: "/api/v1/uploads/cover.png" });
    await flushPromises();
    expect(create().disabled).toBe(false);
  });

  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.duplicates.mockResolvedValue([]);
    api.propose.mockResolvedValue({ id: "p1" });
  });

  it("un membre envoie une correction en proposition (tags compris), sans écrire", async () => {
    const w = await mountDialog(true);
    await edit("Tome 1 (corrigé)");
    await save();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.propose).toHaveBeenCalledWith({
      kind: "catalog",
      title: "Correction : Tome 1 (corrigé)",
      payload: {
        items: [
          {
            id: "i1",
            item_type_id: "t1",
            attributes: { title: "Tome 1 (corrigé)", isbn: "978" },
            tags: ["manga"],
          },
        ],
        relations: [],
      },
      submit: true,
    });
    expect(w.emitted("saved")).toBeTruthy();
  });

  it("signale un doublon au premier clic, enregistre au second", async () => {
    api.duplicates.mockResolvedValue([
      { field: "isbn", value: "978", item: { ...item, id: "i2" } },
    ]);
    await mountDialog(false);
    await edit("Tome 1 bis");
    await save();
    expect(api.duplicates).toHaveBeenCalledWith(
      "t1",
      { title: "Tome 1 bis", isbn: "978" },
      "i1",
    );
    expect(document.querySelector('[data-test="duplicates"]')).not.toBeNull();
    expect(api.update).not.toHaveBeenCalled();
    await save();
    expect(api.update).toHaveBeenCalledTimes(1);
  });
});

describe("ItemEditDialog — erreurs et fermeture", () => {
  const required = {
    id: "t3",
    name: "Note",
    attributes_schema: {
      type: "object",
      "x-label": "{title}",
      required: ["title"],
      properties: { title: { type: "string" } },
    },
  } as unknown as ItemType;

  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.duplicates.mockResolvedValue([]);
  });

  async function mountCreate() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const w = mount(ItemEditDialog, {
      props: { visible: false, item: null, itemTypes: [required] },
      global: { plugins: [ElementPlus, router] },
      attachTo: document.body,
    });
    await w.setProps({ visible: true });
    await flushPromises();
    await w.findComponent(ElOption).trigger("click");
    await flushPromises();
    return w;
  }
  const titleInput = () =>
    document.querySelector<HTMLInputElement>(".el-dialog input[id$='-title']")!;

  // Audit U-016 : « Créer » refusé ne faisait rien de visible, l'erreur restait hors de vue en haut de la feuille.
  it("un envoi refusé place le focus sur le champ en erreur, et de même pour une erreur du serveur", async () => {
    await mountCreate();
    await save();
    expect(api.create).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(titleInput());
    expect(titleInput().getAttribute("aria-invalid")).toBe("true");

    api.create.mockRejectedValue({
      api: { message: "refusé", fieldErrors: { title: "déjà pris" } },
    });
    titleInput().value = "Liste de courses";
    titleInput().dispatchEvent(new Event("input"));
    await flushPromises();
    (document.activeElement as HTMLElement).blur();
    await save();
    expect(api.create).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(titleInput());
    expect(
      document.getElementById(titleInput().getAttribute("aria-describedby")!)
        ?.textContent,
    ).toContain("déjà pris");
  });

  // Audit U-019 : la croix, Échap ou le voile effaçaient la fiche saisie, images envoyées comprises.
  it("une fiche modifiée ne se ferme qu'après confirmation ; intacte, elle se ferme d'emblée", async () => {
    const w = await mountDialog(false);
    const cancel = () =>
      [
        ...document.querySelectorAll<HTMLButtonElement>(
          ".el-dialog__footer button",
        ),
      ]
        .find((b) => b.textContent?.trim() === "Annuler")!
        .click();
    cancel();
    await flushPromises();
    expect(document.querySelector(".el-message-box")).toBeNull();
    expect(w.emitted("update:visible")).toEqual([[false]]);

    await w.setProps({ visible: false });
    await w.setProps({ visible: true });
    await flushPromises();
    await edit("Tome 1 (corrigé)");
    document.querySelector<HTMLElement>(".el-dialog__headerbtn")!.click();
    await flushPromises();
    const box = document.querySelector(".el-message-box")!;
    expect(box.textContent).toContain("Fermer sans terminer ?");
    box
      .querySelector<HTMLButtonElement>(
        ".el-message-box__btns button:first-child",
      )!
      .click();
    await flushPromises();
    expect(w.emitted("update:visible")).toHaveLength(1);

    cancel();
    await flushPromises();
    [
      ...document.querySelectorAll<HTMLButtonElement>(
        ".el-message-box__btns .el-button--danger",
      ),
    ]
      .slice(-1)[0]!
      .click();
    await flushPromises();
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
  });
});
