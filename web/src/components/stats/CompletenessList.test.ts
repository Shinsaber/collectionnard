import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Completeness, ItemType } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import CompletenessList from "./CompletenessList.vue";

function itemType(name: string): ItemType {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name: f.name,
    attributes_schema: f.schema as Record<string, unknown>,
    display_order: 0,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}
const edition = itemType("Edition");
const season = itemType("Season");

function entry(
  id: string,
  type: ItemType,
  attributes: Record<string, unknown>,
  owned: number,
  total: number,
): Completeness {
  return { item: { id, item_type_id: type.id, attributes }, owned, total };
}

/** `n` éditions, nommées « Série 1 », « Série 2 »… */
const editions = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    entry(`e${i + 1}`, edition, { title: `Série ${i + 1}` }, 1, 10),
  );

function mountList(props: {
  entries: Completeness[];
  itemTypes?: ItemType[];
  truncated?: boolean;
  linkItems?: boolean;
}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(CompletenessList, {
    props: { itemTypes: [edition, season], ...props },
    global: { plugins: [ElementPlus, router] },
  });
}

const rows = (w: ReturnType<typeof mountList>) =>
  w.findAll('[data-test="completeness-row"]');
const names = (w: ReturnType<typeof mountList>) =>
  rows(w).map((r) => r.find("a").text());

describe("CompletenessList", () => {
  it("nomme chaque ensemble d'après le x-label de son type et compte ce qui est possédé", () => {
    const w = mountList({
      entries: [
        entry(
          "e1",
          edition,
          { title: "Dragon Ball (Glénat)", isbn: "x" },
          30,
          42,
        ),
        entry("e2", season, { title: { fr: "Saison 1" }, number: 1 }, 7, 7),
      ],
    });
    const [first, second] = rows(w);
    expect(first!.find("a").text()).toBe("Dragon Ball (Glénat)");
    expect(first!.find("a").attributes("href")).toBe("/items/e1");
    expect(first!.text()).toContain("30 sur 42");
    expect(second!.find("a").text()).toBe("Saison 1");
    expect(second!.text()).toContain("Complet");
    expect(second!.text()).not.toContain("7 sur 7");
  });

  it("sans type connu, montre le début de l'identifiant plutôt qu'un champ deviné", () => {
    const w = mountList({
      itemTypes: [],
      entries: [
        entry("e0000000-0000-0000-0000-000000000099", edition, {}, 1, 2),
      ],
    });
    expect(rows(w)[0]!.find("a").text()).toBe("e0000000");
  });

  it("montre dix ensembles, puis tous avec « Tout afficher », et revient à dix avec « Réduire »", async () => {
    const w = mountList({ entries: editions(12) });
    expect(names(w)).toHaveLength(10);
    expect(names(w)).not.toContain("Série 11");
    const toggle = w.findAll("button").find((b) => b.text().includes("Tout"))!;
    expect(toggle.text()).toBe("Tout afficher (12)");

    await toggle.trigger("click");
    expect(names(w)).toHaveLength(12);
    expect(names(w).slice(10)).toEqual(["Série 11", "Série 12"]);
    expect(toggle.text()).toBe("Réduire");

    await toggle.trigger("click");
    expect(names(w)).toHaveLength(10);
  });

  it("n'offre pas « Tout afficher » quand tout tient en dix lignes", () => {
    const w = mountList({ entries: editions(10) });
    expect(names(w)).toHaveLength(10);
    expect(w.find("button").exists()).toBe(false);
  });

  it("sans liens (lecteur d'une page publique), le libellé n'est pas cliquable", () => {
    const w = mountList({ entries: editions(1), linkItems: false });
    expect(rows(w)[0]!.find("a").exists()).toBe(false);
    expect(rows(w)[0]!.text()).toContain("Série 1");
  });

  it("prévient seulement quand le serveur a tronqué la liste", async () => {
    const w = mountList({ entries: editions(1) });
    expect(w.text()).not.toContain("Seuls les 200 premiers");
    await w.setProps({ truncated: true });
    expect(w.text()).toContain("Seuls les 200 premiers ensembles sont listés.");
  });
});
