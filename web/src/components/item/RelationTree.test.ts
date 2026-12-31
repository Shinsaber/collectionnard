import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElDropdown } from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Item, ItemRelation } from "@/api/types";
import { i18n } from "@/i18n";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import RelationTree from "./RelationTree.vue";

// Audit Q-005 : le composant des relations (menu « ⋮ », sous-relations) n'avait aucun test.
const api = vi.hoisted(() => ({
  relations: vi.fn(),
  relatedCollections: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: api,
  extractApiError: () => ({ message: "" }),
}));

const ME = "e0000000-0000-0000-0000-000000000001";

/** Réponse paginée de `GET /items/{id}/relations` (une page). */
function page<T>(data: T[]) {
  return { data, total: data.length, page: 1, per_page: 100, total_pages: 1 };
}

function relationType(name: string, fr: string) {
  return {
    id: `rt-${name}`,
    name,
    attributes_schema: {
      type: "object",
      "x-title": { fr },
      "x-labels": { fr: { order: "Ordre", role: "Rôle" } },
      properties: { order: { type: "integer" }, role: { type: "string" } },
    },
  } as unknown as ItemRelation["relation_type"];
}

/** Type de relation d'un paquet, tel que la fixture le porte (x-sort compris). */
function packagedType(name: string) {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name,
    attributes_schema: f.schema,
  } as unknown as ItemRelation["relation_type"];
}

function item(id: string, title: string, type = "Episode", fr = "Épisode") {
  return {
    id,
    item_type_id: `b-${type}`,
    attributes: { title },
    tags: [],
    item_type: {
      id: `b-${type}`,
      name: type,
      attributes_schema: { "x-label": "{title}", "x-title": { fr } },
    },
  } as unknown as Item;
}

function rel(
  id: string,
  type: ItemRelation["relation_type"],
  source: Item,
  target: Item,
  attributes: Record<string, unknown>,
): ItemRelation {
  return {
    id,
    relation_type_id: type!.id,
    relation_type: type,
    source_item_id: source.id,
    source_item: source,
    target_item_id: target.id,
    target_item: target,
    attributes,
    created_at: "2026-10-18T00:00:00Z",
    updated_at: "2026-10-18T00:00:00Z",
  } as ItemRelation;
}

const me = item(ME, "Breaking Bad", "Series", "Série");
const contains = packagedType("contains_episode"); // x-sort ["number", "part"]
const credited = relationType("credited", "Crédité"); // sans x-sort
const pilot = rel("r-pilot", contains, me, item("ep-2", "Pilote"), {
  number: 3,
});
const first = rel("r-first", contains, me, item("ep-1", "Cat's in the Bag"), {
  number: 1,
});
const actor = rel(
  "r-actor",
  credited,
  item("p-1", "Bryan Cranston", "Person", "Personne"),
  me,
  { role: "actor" },
);

function mountTree(
  props: Partial<InstanceType<typeof RelationTree>["$props"]> = {},
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(RelationTree, {
    props: { relations: [pilot, actor, first], contextItemId: ME, ...props },
    global: { plugins: [ElementPlus, router], stubs: { ItemCover: true } },
  });
}

describe("RelationTree", () => {
  beforeEach(() => {
    setActivePinia(createPinia()); // cache des méta-types lu par le composant (vide ici)
    api.relations.mockReset().mockResolvedValue(page([]));
    api.relatedCollections.mockReset().mockResolvedValue([]);
  });

  it("groupe les relations par type, les trie par ordre et affiche sens, libellé et attributs", async () => {
    const w = mountTree();
    await flushPromises();
    const groups = w.findAll('[data-test="relation-group"]');
    expect(groups.map((g) => g.find("h3").text())).toEqual([
      "Contient l'épisode · 2",
      "Crédité · 1",
    ]);
    // Dans le premier groupe : l'ordre 1 avant l'ordre 3, lien vers la fiche de l'item lié.
    const rows = groups[0]!.findAll("li");
    expect(rows.map((r) => r.text())).toEqual([
      expect.stringContaining("#1"),
      expect.stringContaining("#3"),
    ]);
    // Retour du 2026-12-30 : titre et type forment un seul lien, sinon la cible de 44 px laisse un vide entre eux.
    const [title, type] = rows[0]!.findAll("a[href='/items/ep-1'] > span");
    expect(title!.text()).toBe("Cat's in the Bag");
    expect(type!.text()).toBe("Épisode");
    // Audit U-045 : un titre long passe sur deux lignes au lieu d'être coupé sans recours.
    expect(title!.classes()).toEqual(
      expect.arrayContaining(["line-clamp-2", "break-words"]),
    );
    // Relation entrante : la personne, et son attribut hors `order` en pastille libellée.
    const incoming = groups[1]!.find("li");
    expect(incoming.find("a[href='/items/p-1'] > span").text()).toBe(
      "Bryan Cranston",
    );
    expect(incoming.text()).toContain("Rôle : actor");
    expect(api.relatedCollections).toHaveBeenCalledWith(ME);
  });

  // Audit C-008 : le rang suit le x-sort du type, et non une clé que le socle nommerait.
  it("trie et numérote par les clés de x-sort : disque, puis piste", async () => {
    const includes = packagedType("includes_episode"); // x-sort ["disc", "track"]
    const ep = (id: string, disc: number, track: number) =>
      rel(`r-${id}`, includes, me, item(id, id), { disc, track });
    const w = mountTree({
      relations: [ep("d2t1", 2, 1), ep("d1t2", 1, 2), ep("d1t1", 1, 1)],
    });
    await flushPromises();
    const rows = w.findAll('[data-test="relation-group"] li');
    expect(rows.map((r) => r.find("a > span").text())).toEqual([
      "d1t1",
      "d1t2",
      "d2t1",
    ]);
    const badge = rows[1]!.find("span.font-mono");
    expect(badge.text()).toBe("#1.2");
    expect(badge.attributes("title")).toBe("Disque · Piste");
    // Le rang est dans le badge : disque et piste ne sont pas répétés en pastilles.
    expect(rows[1]!.text()).not.toContain("Disque");
  });

  it("ne numérote pas un type sans x-sort, même s'il a un attribut order", async () => {
    const w = mountTree({
      relations: [rel("r-x", credited, me, item("p-2", "Anna"), { order: 2 })],
    });
    await flushPromises();
    const row = w.find('[data-test="relation-group"] li');
    expect(row.text()).not.toContain("#2");
    expect(row.text()).toContain("Ordre : 2");
  });

  it("émet modifier / supprimer depuis le menu « ⋮ », absent en lecture seule", async () => {
    const w = mountTree();
    await flushPromises();
    const menus = w.findAllComponents(ElDropdown);
    expect(menus).toHaveLength(3);
    menus[0]!.vm.$emit("command", "edit");
    menus[0]!.vm.$emit("command", "delete");
    expect(w.emitted("edit")?.[0]?.[0]).toMatchObject({ id: "r-first" });
    expect(w.emitted("delete")?.[0]?.[0]).toMatchObject({ id: "r-first" });

    const readonly = mountTree({ showDelete: false });
    await flushPromises();
    expect(readonly.findAllComponents(ElDropdown)).toHaveLength(0);
    expect(readonly.find('[data-test="relation-more"]').exists()).toBe(false);
  });

  // Audit Q-022 : au-delà d'une page, les sous-relations ne sont plus tronquées sans le dire.
  it("signale les sous-relations au-delà de la page, avec un lien vers la fiche", async () => {
    api.relations.mockResolvedValue({
      ...page([
        rel(
          "r-sub",
          credited,
          item("ep-1", "Cat's in the Bag"),
          item("p-2", "Anna Gunn"),
          {},
        ),
      ]),
      total: 130,
    });
    const w = mountTree({ relations: [first] });
    await flushPromises();
    await w.find('li button[aria-expanded="false"]').trigger("click");
    await flushPromises();
    const more = w.find('[data-test="sub-relations-more"]');
    expect(more.text()).toBe("… et 129 de plus, sur sa fiche");
    expect(more.find("a").attributes("href")).toBe("/items/ep-1");
  });

  it("déplie les sous-relations de l'item lié à la demande", async () => {
    api.relations.mockResolvedValue(
      page([
        rel(
          "r-sub",
          credited,
          item("ep-1", "Cat's in the Bag"),
          item("p-2", "Anna Gunn", "Person", "Personne"),
          {
            role: "actor",
          },
        ),
      ]),
    );
    const w = mountTree();
    await flushPromises();
    const toggle = w.find(
      '[data-test="relation-group"] li button[aria-expanded="false"]',
    );
    await toggle.trigger("click");
    await flushPromises();
    expect(api.relations).toHaveBeenCalledWith("ep-1");
    expect(
      w
        .find('[data-test="relation-group"] li button[aria-expanded="true"]')
        .exists(),
    ).toBe(true);
    // Sous-arbre imbriqué : la relation de l'épisode, sans menu (lecture seule).
    const nested = w.findAllComponents(RelationTree);
    expect(nested.length).toBeGreaterThanOrEqual(1);
    expect(w.text()).toContain("Anna Gunn");

    // Une relation sans sous-relation sortante : message dédié.
    api.relations.mockResolvedValue(page([]));
    const other = mountTree({ relations: [pilot] });
    await flushPromises();
    await other.find('li button[aria-expanded="false"]').trigger("click");
    await flushPromises();
    expect(api.relations).toHaveBeenLastCalledWith("ep-2");
    expect(other.text()).toContain(
      i18n.global.t("items.relations.noSubRelations"),
    );
  });

  // Audit C-030 : l'échec passait pour « Aucune sous-relation », et se gardait comme un résultat.
  it("des sous-relations qui ne se chargent pas : l'échec est dit, et replier puis déplier relit", async () => {
    const empty = i18n.global.t("items.relations.noSubRelations");
    api.relations
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValue(page([]));
    const w = mountTree({ relations: [pilot] });
    await flushPromises();
    await w.find("li button[aria-expanded]").trigger("click");
    await flushPromises();
    await expectLoadErrorThenRetry(w.element, empty);
    expect(w.text()).toContain(empty);

    api.relations.mockReset().mockRejectedValueOnce(new Error("réseau"));
    api.relations.mockResolvedValue(page([]));
    const again = mountTree({ relations: [pilot] });
    await flushPromises();
    const toggle = again.find("li button[aria-expanded]");
    for (let i = 0; i < 3; i++) {
      await toggle.trigger("click");
      await flushPromises();
    }
    expect(api.relations).toHaveBeenCalledTimes(2);
    expect(again.text()).toContain(empty);
  });
});

// Audit U-035 : le sens d'une relation n'était donné que par une flèche masquée ; parent et enfants se confondaient.
describe("RelationTree — sens en mots", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.relations.mockReset().mockResolvedValue(page([]));
    api.relatedCollections.mockReset().mockResolvedValue([]);
  });

  it("dit le sens de chaque relation aux lecteurs d'écran", async () => {
    const w = mountTree();
    await flushPromises();
    const directions = w
      .findAll('[data-test="relation-group"] li .sr-only')
      .map((s) => s.text())
      .filter((s) => s.startsWith("Lien"));
    expect(directions).toEqual([
      "Lien depuis cette fiche :",
      "Lien depuis cette fiche :",
      "Lien vers cette fiche :",
    ]);
  });
});
