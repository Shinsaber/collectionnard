import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type {
  Collection,
  CollectionType,
  ItemCollectionMembership,
} from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import ItemCollectionsCard from "./ItemCollectionsCard.vue";

const ownershipFixture = fixtures.find((f) => f.name === "Ownership")!;
const ownership: CollectionType = {
  id: ownershipFixture.id,
  name: ownershipFixture.name,
  attributes_schema: ownershipFixture.schema as Record<string, unknown>,
  item_type_ids: [],
  created_at: "",
  updated_at: "",
};

function membership(
  over: Partial<ItemCollectionMembership> = {},
  collection: Partial<Collection> = {},
): ItemCollectionMembership {
  return {
    lot_id: "l1",
    quantity: 1,
    attributes: {},
    ...over,
    collection: {
      id: "c1",
      user_id: "u1",
      collection_type_id: ownership.id,
      collection_type: ownership,
      name: "Ma bédéthèque",
      item_count: 1,
      copy_count: 1,
      visibility: "private",
      hidden_fields: null,
      item_type_ids: [],
      default_sort: "",
      group_by: null,
      created_at: "",
      updated_at: "",
      ...collection,
    },
  };
}

function mountCard(memberships: ItemCollectionMembership[], bare = false) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(ItemCollectionsCard, {
    props: { memberships, bare },
    global: { plugins: [ElementPlus, router] },
  });
}

describe("ItemCollectionsCard", () => {
  it("montre chaque lot avec sa collection, ses exemplaires et ses attributs renseignés", () => {
    const w = mountCard([
      membership({
        quantity: 2,
        attributes: {
          condition: "very_good",
          purchase_price: 12.5,
          photos: {
            condition: ["/api/v1/uploads/a.jpg", "/api/v1/uploads/b.jpg"],
          },
        },
      }),
    ]);
    expect(w.find("h2").text()).toBe("Dans vos collections");
    const article = w.find("article");
    const link = article.find("a");
    expect(link.text()).toBe("Ma bédéthèque");
    expect(link.attributes("href")).toBe("/collections/c1");
    expect(article.text()).toContain("Possession");
    expect(article.text()).toContain("2 exemplaires");

    const rows = article
      .findAll("dl > div")
      .map((d) => [d.find("dt").text(), d.find("dd").text()]);
    // Ordre du schéma ; la date non renseignée et la galerie n'y sont pas.
    expect(rows).toEqual([
      ["État physique :", "Très bon"],
      ["Prix d'achat (unitaire) :", "12,5"],
    ]);
    expect(article.text()).toContain("Photos de l'exemplaire");
    expect(
      article
        .findAll('[data-test="gallery-thumbs"] img')
        .map((i) => i.attributes("alt")),
    ).toEqual(["Photos de l'exemplaire 1", "Photos de l'exemplaire 2"]);
  });

  it("tait les exemplaires d'un lot unique, les attributs vides et la galerie sans photo", () => {
    const w = mountCard(
      [membership({ attributes: { photos: { condition: [] } } })],
      true,
    );
    expect(w.get("h2").classes()).toEqual(["sr-only"]);
    const article = w.find("article");
    expect(article.text()).not.toContain("exemplaire");
    expect(article.find("dl").exists()).toBe(false);
    expect(article.find('[data-test="gallery-thumbs"]').exists()).toBe(false);
  });

  it("garde un repère quand le type de la collection manque", () => {
    const w = mountCard([
      membership({}, { collection_type: undefined }),
      membership({ lot_id: "l2" }, { id: "c2", name: "Liste de souhaits" }),
    ]);
    const articles = w.findAll("article");
    expect(articles).toHaveLength(2);
    expect(articles[0]!.text()).toContain("?");
    expect(articles[1]!.find("a").attributes("href")).toBe("/collections/c2");
  });

  it("propose l'ajout, avec un texte adapté quand l'item n'est dans aucune collection", async () => {
    const empty = mountCard([]);
    const add = empty.find("button");
    expect(add.text()).toBe(
      "Pas encore dans une de vos collections : l'ajouter",
    );
    await add.trigger("click");
    expect(empty.emitted("add")).toHaveLength(1);

    const filled = mountCard([membership()]);
    expect(filled.find("button").text()).toBe("Ajouter à une collection");
  });
});

// Audit U-046 : dans l'onglet de la fiche, le titre restait absent ; un h2 par panneau, réservé aux lecteurs d'écran.
describe("ItemCollectionsCard — titre", () => {
  it("garde son h2 en mode « bare », pour les lecteurs d'écran", () => {
    const w = mountCard([], true);
    expect(w.get("h2").classes()).toEqual(["sr-only"]);
    expect(w.get("h2").text()).toBe("Dans vos collections");
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("un échec se dit à la place de « pas encore dans une collection », et demande à réessayer", async () => {
    const w = mountCard([]);
    expect(w.text()).toContain("Pas encore dans une de vos collections");
    await w.setProps({ error: new Error("réseau") });
    expect(w.text()).not.toContain("Pas encore dans une de vos collections");
    await w.get('[data-test="load-retry"]').trigger("click");
    expect(w.emitted("retry")).toHaveLength(1);
  });
});
