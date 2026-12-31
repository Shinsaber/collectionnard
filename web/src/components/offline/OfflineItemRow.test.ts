import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { OfflineSnapshot } from "@/api/types";
import { buildRows } from "@/lib/offlineSearch";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import OfflineItemRow from "./OfflineItemRow.vue";

const fixture = (name: string) => {
  const f = fixtures.find((x) => x.name === name)!;
  return { id: f.id, name: f.name, attributes_schema: f.schema };
};
const volume = fixture("Volume");
const ownership = fixture("Ownership");
const wishlist = fixture("Wishlist");

/** Une ligne de la copie hors ligne, construite comme la vue la construit (`buildRows`). */
function row(entries: OfflineSnapshot["entries"]) {
  const snap = {
    generated_at: "2026-11-12T08:00:00Z",
    user: { id: "a0000000-0000-0000-0000-000000000002" },
    item_types: [volume],
    collection_types: [ownership, wishlist],
    collections: [
      { id: "c1", name: "Mes mangas", collection_type_id: ownership.id },
      { id: "c2", name: "À offrir", collection_type_id: wishlist.id },
    ],
    items: [
      {
        id: "e0000000-0000-0000-0000-000000000401",
        item_type_id: volume.id,
        attributes: { number: 1, title: { fr: "Romance Dawn" } },
      },
    ],
    entries,
  } as unknown as OfflineSnapshot;
  return buildRows(snap, "fr")[0]!;
}

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
});

function mountRow(entries: OfflineSnapshot["entries"], linkable: boolean) {
  return mount(OfflineItemRow, {
    props: { row: row(entries), linkable },
    slots: { cover: '<div data-test="cover">couverture</div>' },
    global: { plugins: [router] },
  });
}

const entry = (
  collection_id: string,
  quantity: number,
  attributes: Record<string, unknown> = {},
) => ({
  id: `lot-${collection_id}`,
  collection_id,
  item_id: "e0000000-0000-0000-0000-000000000401",
  quantity,
  attributes,
  added_at: "2026-11-01T00:00:00Z",
});

describe("OfflineItemRow", () => {
  it("affiche le libellé, le type et chaque collection avec ses attributs dans l'ordre du schéma", () => {
    const w = mountRow(
      [
        entry("c1", 3, { purchase_price: 6.9, condition: "very_good" }),
        entry("c2", 1),
      ],
      true,
    );
    expect(w.find('[data-test="cover"]').exists()).toBe(true);
    const link = w.find("a");
    // Titre et type dans un seul lien (RelationTree) : 44 px au toucher, sans vide entre eux.
    expect(link.findAll(":scope > span").map((s) => s.text())).toEqual([
      "1. Romance Dawn",
      "Tome",
    ]);
    expect(link.attributes("href")).toBe(
      "/items/e0000000-0000-0000-0000-000000000401",
    );

    const lines = w.findAll("div.text-xs");
    expect(lines).toHaveLength(2);
    const chips = lines[0]!
      .findAll("span.rounded-full")
      .map((s) => s.text().replace(/\s+/g, " "));
    // Libellés et valeurs d'enum traduits (x-labels, x-enum-labels), ordre de x-order.
    expect(chips).toEqual([
      "Mes mangas · ×3",
      "État physique : Très bon",
      "Prix d'achat (unitaire) : 6,9",
    ]);
    // Un seul exemplaire : pas de « ×1 ».
    expect(lines[1]!.text()).toBe("À offrir");
  });

  it("sans réseau, le libellé n'est pas un lien (la fiche ne s'ouvrirait pas)", () => {
    const w = mountRow([entry("c1", 1)], false);
    expect(w.find("a").exists()).toBe(false);
    expect(w.text()).toContain("1. Romance Dawn");
  });

  it("en ligne, ouvre la fiche de l'item", async () => {
    const w = mountRow([entry("c1", 1)], true);
    await w.find("a").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(
      "/items/e0000000-0000-0000-0000-000000000401",
    );
  });
});
