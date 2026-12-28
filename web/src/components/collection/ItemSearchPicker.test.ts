import { slowly } from "../../../tests/slowApi";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../../tests/a11y";
import ScanButton from "@/components/common/ScanButton.vue";
import type { Item, ItemType } from "@/api/types";
import ItemSearchPicker from "./ItemSearchPicker.vue";

const api = vi.hoisted(() => ({ list: vi.fn(), itemTypes: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemApi: { list: api.list },
  itemTypeApi: { list: api.itemTypes },
  extractApiError: () => ({ message: "" }),
}));

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const itemType = (name: string): ItemType => ({
  id: fixture(name).id,
  name,
  attributes_schema: fixture(name).schema,
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
});
const volume = itemType("Volume");
const film = itemType("Film");
const tome = (id: string, number: number, title: string) =>
  ({
    id,
    item_type_id: volume.id,
    item_type: volume,
    attributes: { number, title },
    tags: [],
  }) as unknown as Item;
const lotus = tome("e1", 5, "Le Lotus bleu");
const cigares = tome("e2", 4, "Les Cigares du pharaon");

async function mountPicker(allowedTypeIds?: string[]) {
  const w = mount(ItemSearchPicker, {
    props: {
      selected: null,
      allowedTypeIds,
      "onUpdate:selected": (v: Item | null) => w.setProps({ selected: v }),
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await (w.vm as unknown as { reset: () => Promise<void> }).reset();
  await flushPromises();
  return w;
}
type W = Awaited<ReturnType<typeof mountPicker>>;

async function search(w: W, text: string) {
  const input = w.get<HTMLInputElement>('input[placeholder="Rechercher…"]');
  await input.setValue(text);
  await input.trigger("keyup", { key: "Enter" });
  await flushPromises();
}
const radios = (w: W) => w.findAll<HTMLInputElement>('input[type="radio"]');
const status = (w: W) => w.get('[data-test="search-status"]').text();

enableAutoUnmount(afterEach);

describe("ItemSearchPicker", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue({ data: [lotus, cigares], total: 2 });
    api.itemTypes.mockResolvedValue({
      data: [volume, film],
      total: 2,
      total_pages: 1,
    });
  });

  // Audit U-003 : les résultats étaient les lignes d'un ElTable, qu'Element Plus ne rend pas focalisables.
  it("présente les résultats en radios natives d'un même groupe, choisis et validés au clavier", async () => {
    const w = await mountPicker();
    await search(w, "tintin");
    expect(api.list).toHaveBeenCalledWith({ search: "tintin", per_page: 10 });
    const group = radios(w);
    expect(group).toHaveLength(2);
    expect(new Set(group.map((r) => r.attributes("name"))).size).toBe(1);
    expect(
      w.findAll('[data-test="search-result"]').map((r) => r.text()),
    ).toEqual([
      expect.stringContaining("5. Le Lotus bleu"),
      expect.stringContaining("4. Les Cigares du pharaon"),
    ]);
    expect(w.get('[data-test="search-result"]').text()).toContain("Tome");

    // Les flèches cochent le radio suivant : le navigateur émet `change`.
    group[1]!.element.checked = true;
    await group[1]!.trigger("change");
    expect(w.emitted("update:selected")?.slice(-1)[0]).toEqual([cigares]);
    expect(group[1]!.element.checked).toBe(true);
    await group[1]!.trigger("keydown", { key: "Enter" });
    expect(w.emitted("confirm")).toHaveLength(1);
    await expectAccessible(w, "ItemSearchPicker");
  });

  it("annonce le nombre de résultats, ou qu'il faut affiner", async () => {
    const w = await mountPicker();
    expect(status(w)).toBe("");
    await search(w, "tintin");
    expect(status(w)).toBe("2 résultats pour « tintin »");
    api.list.mockResolvedValue({ data: [lotus], total: 1 });
    await search(w, "");
    expect(status(w)).toBe("1 item");
    api.list.mockResolvedValue({ data: [lotus, cigares], total: 37 });
    await search(w, "le");
    expect(status(w)).toBe(
      "Les 2 premiers résultats sur 37 : affinez la recherche.",
    );
  });

  // Audit U-004 : une recherche sans résultat laissait actif le choix précédent.
  it("une nouvelle recherche efface le choix ; sans résultat, elle le dit", async () => {
    const w = await mountPicker();
    await search(w, "tintin");
    await radios(w)[0]!.trigger("change");
    expect(w.props("selected")).toEqual(lotus);
    api.list.mockResolvedValue({ data: [], total: 0 });
    await search(w, "aieauie");
    expect(w.props("selected")).toBeNull();
    expect(radios(w)).toHaveLength(0);
    expect(w.find("fieldset").exists()).toBe(false);
    expect(status(w)).toBe("Aucun item ne correspond à « aieauie »");
  });

  it("type de collection limité : sélecteur sur le premier type permis, recherche filtrée", async () => {
    const w = await mountPicker([volume.id]);
    expect(w.get(".el-select").text()).toContain("Tome");
    await search(w, "tintin");
    expect(api.list).toHaveBeenCalledWith({
      search: "tintin",
      per_page: 10,
      item_type_id: volume.id,
    });
  });

  it("sans limite de type, pas de sélecteur ni de chargement des types", async () => {
    const w = await mountPicker([]);
    expect(w.find(".el-select").exists()).toBe(false);
    expect(api.itemTypes).not.toHaveBeenCalled();
  });

  it("cherche le code-barres lu par le scanner", async () => {
    const w = await mountPicker();
    w.findComponent(ScanButton).vm.$emit("detected", "9782203001169", "ean_13");
    await flushPromises();
    expect(api.list).toHaveBeenCalledWith({
      search: "9782203001169",
      per_page: 10,
    });
    expect(
      w.get<HTMLInputElement>('input[placeholder="Rechercher…"]').element.value,
    ).toBe("9782203001169");
  });

  it("signale l'échec de la recherche, sans rien annoncer", async () => {
    api.list.mockRejectedValue(new Error("réseau"));
    const w = await mountPicker();
    await search(w, "tintin");
    expect(
      document.body.querySelector(".el-message--error")?.textContent,
    ).toContain("Recherche impossible");
    expect(radios(w)).toHaveLength(0);
    expect(status(w)).toBe("");
  });

  // Audit Q-040
  it("ne montre que les résultats de la dernière recherche", async () => {
    const w = await mountPicker();
    const slow = slowly(api.list);
    await search(w, "tin");
    await search(w, "tintin");
    await slow.answer(1, { data: [lotus], total: 1 });
    await slow.answer(0, { data: [lotus, cigares], total: 2 });
    expect(radios(w)).toHaveLength(1);
    expect(status(w)).toBe("1 résultat pour « tintin »");
    // Dialogue rouvert : la recherche d'avant ne revient pas.
    await search(w, "tard");
    await (w.vm as unknown as { reset: () => Promise<void> }).reset();
    await slow.answer(2, { data: [cigares], total: 1 });
    expect(radios(w)).toHaveLength(0);
  });
});
