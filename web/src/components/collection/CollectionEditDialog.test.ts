import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type { Collection, ItemType } from "@/api/types";
import CollectionEditDialog from "./CollectionEditDialog.vue";

const api = vi.hoisted(() => ({ update: vi.fn(), itemTypes: vi.fn() }));
vi.mock("@/api/client", () => ({
  collectionApi: { update: api.update },
  itemTypeApi: { list: api.itemTypes },
  relationTypeApi: {
    list: vi.fn().mockResolvedValue({ data: [], total: 0, total_pages: 1 }),
  },
  extractApiError: () => ({ message: "" }),
}));

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const volume: ItemType = {
  id: fixture("Volume").id,
  name: "Volume",
  attributes_schema: fixture("Volume").schema,
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
};
const collection = {
  id: "c1",
  user_id: "u1",
  collection_type_id: fixture("Ownership").id,
  collection_type: {
    id: fixture("Ownership").id,
    name: "Ownership",
    attributes_schema: fixture("Ownership").schema,
    item_type_ids: [],
    created_at: "",
    updated_at: "",
  },
  name: "Mes BD",
  description: "Franco-belge",
  item_count: 3,
  copy_count: 4,
  visibility: "private",
  hidden_fields: null,
  item_type_ids: [],
  default_sort: "-quantity",
  group_by: null,
  created_at: "",
  updated_at: "",
} as Collection;

async function openDialog() {
  const w = mount(CollectionEditDialog, {
    props: {
      collection,
      visible: false,
      "onUpdate:visible": (v: boolean) => w.setProps({ visible: v }),
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}
const body = () => document.body;
const nameInput = () => body().querySelector("#col-name") as HTMLInputElement;
const descInput = () =>
  body().querySelector("#col-desc") as HTMLTextAreaElement;
const save = () =>
  body().querySelector('[data-test="collection-save"]') as HTMLButtonElement;
async function type(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  el.value = v;
  el.dispatchEvent(new Event("input"));
  await flushPromises();
}

enableAutoUnmount(afterEach);

describe("CollectionEditDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    setActivePinia(createPinia());
    api.update.mockReset();
    api.itemTypes
      .mockReset()
      .mockResolvedValue({ data: [volume], total: 1, total_pages: 1 });
  });

  it("reprend le nom, la description et les réglages de la collection", async () => {
    await openDialog();
    expect(body().querySelector(".el-dialog__title")?.textContent).toBe(
      "Modifier la collection",
    );
    expect(nameInput().value).toBe("Mes BD");
    expect(descInput().value).toBe("Franco-belge");
    expect(
      body().querySelector('[data-test="settings-sort"]')?.textContent,
    ).toContain("Plus d'exemplaires");
    expect(save().disabled).toBe(true);
  });

  it("enregistre les modifications, nom sans espaces autour", async () => {
    const updated = { ...collection, name: "Mes bandes dessinées" };
    api.update.mockResolvedValue(updated);
    const w = await openDialog();
    await type(nameInput(), "  Mes bandes dessinées ");
    expect(save().disabled).toBe(false);
    save().click();
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith("c1", {
      name: "Mes bandes dessinées",
      description: "Franco-belge",
      item_type_ids: [],
      default_sort: "-quantity",
      group_by: null,
    });
    expect(w.emitted("saved")).toEqual([[updated]]);
    expect(w.emitted("update:visible")?.slice(-1)[0]).toEqual([false]);
    expect(body().querySelector(".el-message--success")?.textContent).toContain(
      "Collection modifiée",
    );
  });

  it("envoie les types d'item acceptés choisis dans les réglages", async () => {
    api.update.mockResolvedValue(collection);
    await openDialog();
    (
      body().querySelector(
        '[data-test="settings-types"] .el-select__wrapper',
      ) as HTMLElement
    ).click();
    await flushPromises();
    (
      [...body().querySelectorAll(".el-select-dropdown__item")].find(
        (o) => o.textContent?.trim() === "Tome",
      ) as HTMLElement
    ).click();
    await flushPromises();
    save().click();
    await flushPromises();
    expect(api.update).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ item_type_ids: [volume.id] }),
    );
  });

  it("refuse un nom vide", async () => {
    await openDialog();
    await type(nameInput(), "   ");
    expect(save().disabled).toBe(true);
  });

  it("signale l'échec de l'API et garde le dialogue ouvert", async () => {
    api.update.mockRejectedValue(new Error("conflit"));
    const w = await openDialog();
    await type(descInput(), "Autre");
    save().click();
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("saved")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
  });

  it("oublie les modifications abandonnées à la réouverture", async () => {
    const w = await openDialog();
    await type(nameInput(), "Brouillon");
    await w.setProps({ visible: false });
    await flushPromises();
    await w.setProps({ visible: true });
    await flushPromises();
    expect(nameInput().value).toBe("Mes BD");
    expect(save().disabled).toBe(true);
  });
});
