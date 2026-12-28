import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { HistoryEntry, Item, ItemHistory } from "@/api/types";
import ItemHistoryCard from "./ItemHistoryCard.vue";

const api = vi.hoisted(() => ({ history: vi.fn(), revert: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemApi: api,
  itemTypeApi: {
    list: () =>
      Promise.resolve({
        data: [
          { id: "t0", name: "Series", attributes_schema: {} },
          { id: "t1", name: "Volume", attributes_schema: {} },
        ],
        total: 2,
      }),
  },
  relationTypeApi: { list: () => Promise.resolve({ data: [], total: 0 }) },
  collectionTypeApi: { list: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));
vi.mock("@/composables/useConfirmDialog", () => ({
  useConfirmDialog: () => ({ confirm: () => Promise.resolve(true) }),
}));

const item = {
  id: "i1",
  item_type_id: "t1",
  attributes: { title: "B" },
  item_type: {
    id: "t1",
    name: "Volume",
    attributes_schema: {
      type: "object",
      "x-labels": { fr: { title: "Titre" } },
      properties: { title: { type: "string" } },
    },
  },
} as unknown as Item;

const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
  kind: "item",
  entity_id: "i1",
  version: 1,
  origin: "direct",
  author: {
    kind: "user",
    user: { username: "camille", display_name: "Camille" },
  },
  before: null,
  after: { title: "A" },
  created_at: "2026-10-01T10:00:00Z",
  ...over,
});

const history: ItemHistory = {
  entries: [
    entry({
      version: 2,
      before: { title: "A" },
      after: { title: "B" },
      author: { kind: "member" },
    }),
    entry({}),
  ],
  truncated: false,
  created: entry({}),
};

async function mountCard(role: "user" | "contributor") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  useAuthStore().user = {
    id: "u",
    username: "u",
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const w = mount(ItemHistoryCard, {
    props: { item },
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return w;
}

describe("ItemHistoryCard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.history.mockReset().mockResolvedValue(history);
    api.revert
      .mockReset()
      .mockResolvedValue({ ...item, attributes: { title: "A" } });
  });

  // Audit U-046 : dans un onglet de la fiche, le titre reste pour les lecteurs d'écran (un h2 par panneau).
  it("en mode « bare », garde son h2 pour les lecteurs d'écran", async () => {
    const w = await mountCard("user");
    await w.setProps({ bare: true });
    expect(w.get("h2").classes()).toEqual(["sr-only"]);
    expect(w.get("h2").text()).toBe("Historique");
  });

  it("attribue la fiche et montre les différences champ par champ", async () => {
    const w = await mountCard("user");
    expect(w.find('[data-test="attribution"]').text()).toContain(
      "Ajouté par Camille",
    );
    expect(w.find('[data-test="attribution"]').text()).toContain("un membre");
    const first = w.findAll('[data-test="history-entry"]')[0]!;
    expect(first.text()).toContain("Titre");
    expect(first.find("del").text()).toBe("A");
    expect(first.find("ins").text()).toBe("B");
    expect(w.find('[data-test="revert-1"]').exists()).toBe(false);
  });

  // Audit S-031 : un import peut changer le type d'une fiche ; l'historique ne le disait pas.
  it("dit qu'une écriture a changé le type de la fiche", async () => {
    api.history.mockResolvedValue({
      ...history,
      entries: [
        entry({
          version: 2,
          origin: "import",
          before: { title: "A" },
          type_change: { from: "t0", to: "t1" },
        }),
        entry({}),
      ],
    });
    const w = await mountCard("user");
    const changes = w.findAll('[data-test="type-change"]');
    expect(changes).toHaveLength(1);
    expect(changes[0]!.text()).toMatch(/Type\s*Series\s*→\s*Volume/);
  });

  // Version 1.0, lot 7 : la fiche retirée garde sa trace dans l'historique de celle qui l'a remplacée.
  it("montre un doublon fusionné, sans le prendre pour une version de la fiche", async () => {
    api.history.mockResolvedValue({
      ...history,
      entries: [
        entry({
          kind: "merged",
          entity_id: "i2",
          version: 9,
          origin: "merge",
          origin_ref: "i1",
          before: { title: "Doublon" },
          after: null,
        }),
        ...history.entries,
      ],
    });
    const w = await mountCard("contributor");
    const first = w.findAll('[data-test="history-entry"]')[0]!;
    expect(first.text()).toContain("Doublon fusionné ici");
    expect(first.text()).toContain("Fusion de doublons");
    expect(first.text()).toContain("Titre");
    expect(first.find("del").text()).toBe("Doublon");
    expect(w.find('[data-test="revert-9"]').exists()).toBe(false);
    expect(w.find('[data-test="revert-2"]').exists()).toBe(false);
    expect(w.find('[data-test="attribution"]').text()).toContain("un membre");
  });

  // Audit C-036 : la fiche rendue par le retour déclenchait une seconde lecture.
  it("un retour relit l'historique une fois", async () => {
    const w = await mountCard("contributor");
    api.history.mockClear();
    await w.get('[data-test="revert-1"]').trigger("click");
    await vi.waitFor(() => expect(w.emitted("reverted")).toBeTruthy());
    await w.setProps({ item: { ...item } });
    await flushPromises();
    expect(api.history).toHaveBeenCalledTimes(1);
  });

  it("un contributeur revient à une version antérieure (pas à la dernière)", async () => {
    const w = await mountCard("contributor");
    expect(w.find('[data-test="revert-2"]').exists()).toBe(false);
    await w.find('[data-test="revert-1"]').trigger("click");
    await flushPromises();
    expect(api.revert).toHaveBeenCalledWith("i1", 1);
    expect(w.emitted("reverted")).toBeTruthy();
  });

  // Audit U-027 : un échec laissait l'onglet vide, sous un message éphémère.
  it("un historique qui ne se charge pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.history.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountCard("user");
    await expectLoadErrorThenRetry(
      w.element,
      "Aucune modification enregistrée.",
    );
    expect(w.findAll("ol > li")).toHaveLength(2);
  });
});
