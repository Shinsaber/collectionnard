import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Item } from "@/api/types";
import BarcodeScannerDialog from "@/components/common/BarcodeScannerDialog.vue";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import ScanView from "./ScanView.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  collections: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: api,
  extractApiError: () => ({ message: "" }),
}));
vi.mock("@/stores/auth", () => ({
  useAuthStore: () => ({ canEditCatalog: true }),
}));
vi.mock("@/stores/metaTypes", () => ({
  useMetaTypes: () => ({
    itemTypes: [],
    loadItemTypes: () => Promise.resolve(),
  }),
}));

const volume = {
  id: "i1",
  item_type_id: "t1",
  attributes: { title: "Tome 1", isbn: "9782505000945" },
  tags: [],
  item_type: {
    id: "t1",
    name: "Volume",
    attributes_schema: {
      type: "object",
      "x-label": "{title}",
      "x-title": { fr: "Tome" },
      properties: {
        title: { type: "string" },
        isbn: { type: "string", "x-identifier": true },
      },
    },
  },
} as unknown as Item;

const stubs = {
  BarcodeScannerDialog: true,
  ItemCover: true,
  AddToCollectionDialog: true,
  BatchAddDialog: true,
  ItemEditDialog: true,
};

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/:any(.*)*",
        name: "external-import",
        component: { template: "<div />" },
      },
    ],
  });
  const w = mount(ScanView, {
    global: { plugins: [ElementPlus, router], stubs },
  });
  await flushPromises();
  return w;
}

async function scan(w: Awaited<ReturnType<typeof mountView>>, code: string) {
  w.findComponent(BarcodeScannerDialog).vm.$emit("detected", code, "ean_13");
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.collections.mockResolvedValue([
    { collection: { id: "c1", name: "Mes BD" }, attributes: {} },
  ]);
});

describe("ScanView", () => {
  it("affiche l'item trouvé, ses collections et le résultat en direct", async () => {
    api.list.mockResolvedValue({ data: [volume], total: 1 });
    const w = await mountView();
    expect(w.text()).toContain("Aucun code scanné");

    await scan(w, "9782505000945");
    expect(api.list).toHaveBeenCalledWith({
      search: "9782505000945",
      per_page: 10,
    });
    const entries = w.find('[data-test="scan-entries"]');
    expect(entries.text()).toContain("9782505000945");
    expect(entries.text()).toContain("Au catalogue");
    expect(entries.text()).toContain("Tome 1");
    expect(entries.text()).toContain("Dans 1 de mes collections");
    expect(w.text()).toContain("1 code");
  });

  it("propose les sources externes et la création pour un code inconnu", async () => {
    // Audit U-004 : le serveur répondait `data: null`, affiché « Recherche impossible » ;
    // le contrat (`data: []`) est gardé par les tests des handlers.
    api.list.mockResolvedValue({ data: [], total: 0 });
    const w = await mountView();
    await scan(w, "5099902988216");
    const entries = w.find('[data-test="scan-entries"]');
    expect(entries.text()).toContain("Absent du catalogue");
    expect(entries.text()).toContain("Chercher dans les sources externes");
    expect(entries.text()).toContain("Créer l'item");
    expect(api.collections).not.toHaveBeenCalled();
  });

  it("remonte un code déjà lu en tête sans nouvelle requête", async () => {
    api.list.mockResolvedValue({ data: [], total: 0 });
    const w = await mountView();
    await scan(w, "1111111111116");
    await scan(w, "2222222222222");
    await scan(w, "1111111111116");
    expect(api.list).toHaveBeenCalledTimes(2);
    const codes = w
      .findAll('[data-test="scan-entries"] [data-test="scan-code"]')
      .map((n) => n.text());
    expect(codes).toEqual(["1111111111116", "2222222222222"]);
    expect(w.text()).toContain("2 codes");
  });
});

describe("ScanView — ajout groupé", () => {
  it("dès deux items trouvés, les propose ensemble, le premier scanné en tête, puis relit leurs collections", async () => {
    const second = { ...volume, id: "i2", attributes: { title: "Tome 2" } };
    api.list
      .mockResolvedValueOnce({ data: [volume], total: 1 })
      .mockResolvedValueOnce({ data: [second], total: 1 });
    const w = await mountView();
    await scan(w, "9782505000945");
    expect(w.find('[data-test="scan-add-all"]').exists()).toBe(false);
    await scan(w, "9782505000952");
    await w.get('[data-test="scan-add-all"]').trigger("click");
    const dialog = w.findComponent(BatchAddDialog);
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("candidates").map((c) => c.label)).toEqual([
      "Tome 1",
      "Tome 2",
    ]);
    api.collections.mockClear();
    dialog.vm.$emit("added");
    await flushPromises();
    expect(api.collections).toHaveBeenCalledTimes(2);
  });
});

// Audit U-030 : en boutique, ouvrir une fiche ou les sources externes pour un code inconnu vidait la liste.
describe("ScanView — liste gardée", () => {
  const codes = (w: Awaited<ReturnType<typeof mountView>>) =>
    w
      .findAll('[data-test="scan-entries"] [data-test="scan-code"]')
      .map((n) => n.text());

  it("retrouve les codes lus en revenant sur la page, et « Vider la liste » les efface", async () => {
    api.list.mockResolvedValue({ data: [volume], total: 1 });
    const w = await mountView();
    await scan(w, "9782505000945");
    await scan(w, "1111111111116");
    w.unmount();

    const back = await mountView();
    expect(codes(back)).toEqual(["1111111111116", "9782505000945"]);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(back.text()).toContain("Tome 1");
    await back
      .findAll("button")
      .find((b) => b.text() === "Vider la liste")!
      .trigger("click");
    await flushPromises();
    expect(back.find('[data-test="scan-entries"]').exists()).toBe(false);
    back.unmount();

    const empty = await mountView();
    expect(empty.find('[data-test="scan-entries"]').exists()).toBe(false);
  });

  it("relance une recherche interrompue en quittant la page", async () => {
    sessionStorage.setItem(
      "colec-scan-entries",
      JSON.stringify([
        {
          code: "9782505000945",
          format: "ean_13",
          status: "loading",
          items: [],
        },
      ]),
    );
    api.list.mockResolvedValue({ data: [volume], total: 1 });
    const w = await mountView();
    expect(api.list).toHaveBeenCalledWith({
      search: "9782505000945",
      per_page: 10,
    });
    expect(w.text()).toContain("Tome 1");
  });
});
