import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ItemType, PayloadRelation, RelationType } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
}));

import { expectAccessible } from "../../../tests/a11y";
import ProposalRelations from "./ProposalRelations.vue";

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const relation = (id: string, order: number): PayloadRelation => ({
  id,
  relation_type_id: fixture("contains_volume").id,
  source_item_id: "e-ed",
  target_item_id: "new-1",
  attributes: { order },
});

function mountRelations(
  props: Partial<InstanceType<typeof ProposalRelations>["$props"]> = {},
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const relations = props.relations ?? [relation("r-new", 2)];
  return mount(ProposalRelations, {
    props: {
      payload: {
        items: [
          {
            id: "new-1",
            item_type_id: fixture("Volume").id,
            attributes: { number: 2, title: { fr: "La Serpe d'or" } },
          },
        ],
        relations,
      },
      relations,
      linked: [{ id: "e-ed", item_type_id: "t", label: "Hachette" }],
      ...props,
    },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
}

// Audit S-031 : le relecteur ne voyait que le nombre de relations.
describe("ProposalRelations", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const metaTypes = useMetaTypes();
    metaTypes.itemTypes = [
      {
        id: fixture("Volume").id,
        name: "Volume",
        attributes_schema: fixture("Volume").schema,
      } as unknown as ItemType,
    ];
    metaTypes.relationTypes = [
      {
        id: fixture("contains_volume").id,
        name: "contains_volume",
        attributes_schema: fixture("contains_volume").schema,
      } as unknown as RelationType,
    ];
  });

  it("nomme les deux bouts d'une relation nouvelle, avec ses attributs", async () => {
    const w = mountRelations();
    const row = w.find('[data-test="proposal-relation"]');
    expect(row.text()).toContain("Nouvelle relation ·");
    expect(row.text()).toMatch(/Hachette.*→.*2\. La Serpe d'or/s);
    // La fiche du catalogue s'ouvre ; l'item encore proposé n'a pas de page.
    expect(row.findAll("a").map((a) => a.attributes("href"))).toEqual([
      "/items/e-ed",
    ]);
    expect(row.find("dd").text()).toBe("2");
    expect(row.find("del").exists()).toBe(false);
    await expectAccessible(w, "ProposalRelations");
    w.unmount();
  });

  it("montre avant et après pour une relation modifiée, et dit quand rien ne change", () => {
    const w = mountRelations({
      relations: [relation("r1", 3), relation("r2", 1)],
      base: { relations: { r1: { order: 1 }, r2: { order: 1 } } },
    });
    const [changed, same] = w.findAll('[data-test="proposal-relation"]');
    expect(changed!.text()).toContain("Modification ·");
    expect(changed!.find("dd").text()).toMatch(/1\s*→\s*3/);
    expect(same!.text()).toContain("Aucun champ changé.");
    w.unmount();
  });

  it("nomme « item lié » une extrémité inconnue", () => {
    const w = mountRelations({ linked: undefined });
    expect(w.text()).toContain("item lié");
    expect(w.findAll("a")).toHaveLength(0);
    w.unmount();
  });
});
