import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElOption, ElSelect } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import type { CollectionType, ItemType } from "@/api/types";
import CollectionSettingsFields from "./CollectionSettingsFields.vue";

const api = vi.hoisted(() => ({ list: vi.fn(), relations: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemTypeApi: api,
  relationTypeApi: { list: api.relations },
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
const manga = itemType("Manga");
const film = itemType("Film");
const collectionType = (item_type_ids: string[]): CollectionType => ({
  id: fixture("Ownership").id,
  name: "Ownership",
  attributes_schema: fixture("Ownership").schema,
  item_type_ids,
  created_at: "",
  updated_at: "",
});

async function mountFields(
  ct: CollectionType,
  itemTypeIds: string[] = [],
  defaultSort = "",
  groupBy: string | null = null,
) {
  const w = mount(CollectionSettingsFields, {
    props: {
      collectionType: ct,
      itemTypeIds,
      defaultSort,
      groupBy,
      "onUpdate:itemTypeIds": (v: string[]) => w.setProps({ itemTypeIds: v }),
      "onUpdate:defaultSort": (v: string) => w.setProps({ defaultSort: v }),
      "onUpdate:groupBy": (v: string | null) => w.setProps({ groupBy: v }),
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
type W = Awaited<ReturnType<typeof mountFields>>;

/** Ouvre un sélecteur et renvoie les libellés de ses options (sa liste déroulante est rendue dans body). */
async function openSelect(w: W, dataTest: string): Promise<string[]> {
  await w
    .find(`[data-test="${dataTest}"] .el-select__wrapper`)
    .trigger("click");
  await flushPromises();
  const select =
    w.findAllComponents(ElSelect)[
      ["settings-types", "settings-sort", "settings-group"].indexOf(dataTest)
    ]!;
  return select.findAllComponents(ElOption).map((o) => o.text());
}
async function pick(label: string) {
  (
    [...document.body.querySelectorAll(".el-select-dropdown__item")].find(
      (o) => o.textContent?.trim() === label,
    ) as HTMLElement
  ).click();
  await flushPromises();
}

enableAutoUnmount(afterEach);

describe("CollectionSettingsFields", () => {
  beforeEach(() => {
    api.relations.mockReset().mockResolvedValue({
      data: [
        {
          id: "contains",
          source_item_type_ids: [manga.id],
          target_item_type_ids: [volume.id],
          attributes_schema: { "x-completeness": true },
        },
      ],
      total: 1,
      total_pages: 1,
    });
    document.body.innerHTML = "";
    setActivePinia(createPinia());
    api.list.mockReset().mockResolvedValue({
      data: [volume, manga, film],
      total: 3,
      total_pages: 1,
    });
  });

  it("ne propose que les types d'item permis par le type de collection", async () => {
    const w = await mountFields(collectionType([volume.id, manga.id]));
    expect(await openSelect(w, "settings-types")).toEqual(["Tome", "Manga"]);
    expect(w.text()).toContain("Facultatif. N'en garder qu'un spécialise");
  });

  it("propose tous les types quand le type de collection n'en limite aucun", async () => {
    const w = await mountFields(collectionType([]));
    expect(await openSelect(w, "settings-types")).toEqual([
      "Tome",
      "Manga",
      "Film",
    ]);
  });

  it("sans tri choisi, montre « Ajoutés récemment » et ne propose que les tris communs", async () => {
    const w = await mountFields(collectionType([volume.id, manga.id]));
    expect(w.find('[data-test="settings-sort"]').text()).toContain(
      "Ajoutés récemment",
    );
    expect(await openSelect(w, "settings-sort")).toEqual([
      "Ajoutés récemment",
      "Ajoutés en premier",
      "Plus d'exemplaires",
    ]);
  });

  it("un seul type accepté spécialise la collection : ses attributs deviennent des tris", async () => {
    const w = await mountFields(collectionType([volume.id, manga.id]));
    await openSelect(w, "settings-types");
    await pick("Tome");
    expect(w.emitted("update:itemTypeIds")?.slice(-1)[0]).toEqual([
      [volume.id],
    ]);
    expect(w.text()).toContain("Collection spécialisée");
    const sorts = await openSelect(w, "settings-sort");
    expect(sorts).toContain("Numéro ↑");
    expect(sorts).toContain("Numéro ↓");
    expect(sorts.slice(0, 3)).toEqual([
      "Ajoutés récemment",
      "Ajoutés en premier",
      "Plus d'exemplaires",
    ]);
    await pick("Numéro ↑");
    expect(w.emitted("update:defaultSort")?.slice(-1)[0]).toEqual([
      "attr.number",
    ]);
  });

  it("revenir à « Ajoutés récemment » émet le tri par défaut de l'API (vide)", async () => {
    const w = await mountFields(
      collectionType([volume.id, manga.id]),
      [],
      "-quantity",
    );
    expect(w.find('[data-test="settings-sort"]').text()).toContain(
      "Plus d'exemplaires",
    );
    await openSelect(w, "settings-sort");
    await pick("Ajoutés récemment");
    expect(w.emitted("update:defaultSort")?.slice(-1)[0]).toEqual([""]);
  });

  it("un tri par un attribut qui n'est plus proposé revient au défaut", async () => {
    const w = await mountFields(
      collectionType([volume.id, manga.id]),
      [volume.id],
      "attr.number",
    );
    expect(w.find('[data-test="settings-sort"]').text()).toContain("Numéro ↑");
    await w.setProps({ itemTypeIds: [volume.id, manga.id] });
    await flushPromises();
    expect(w.emitted("update:defaultSort")?.slice(-1)[0]).toEqual([""]);
  });

  it("signale l'échec du chargement des types d'item", async () => {
    api.list.mockRejectedValue(new Error("réseau"));
    const w = await mountFields(collectionType([]));
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(await openSelect(w, "settings-types")).toEqual([]);
  });

  it("propose de regrouper par ce qui contient les types acceptés (version 1.0, lot 6)", async () => {
    const w = await mountFields(collectionType([]), [volume.id]);
    expect(await openSelect(w, "settings-group")).toEqual([
      "Sans regroupement",
      "Par : Manga",
    ]);
    await pick("Par : Manga");
    expect(w.props("groupBy")).toBe(manga.id);
    // Plus aucun type accepté n'a de parent : le regroupement s'efface.
    await w.setProps({ itemTypeIds: [film.id] });
    await flushPromises();
    expect(w.props("groupBy")).toBeNull();
    expect(w.find('[data-test="settings-group"]').exists()).toBe(false);
  });
});
