import { mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useMetaTypes } from "@/stores/metaTypes";
import type {
  ItemType,
  ProposalConflict,
  ProposalPayload,
  RelationType,
} from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
}));

import { expectAccessible } from "../../../tests/a11y";
import ProposalConflicts from "./ProposalConflicts.vue";

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const volume: ItemType = {
  id: fixture("Volume").id,
  name: "Volume",
  attributes_schema: fixture("Volume").schema as Record<string, unknown>,
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
};
const containsVolume = {
  id: fixture("contains_volume").id,
  name: "contains_volume",
  attributes_schema: fixture("contains_volume").schema,
  source_item_type_ids: [],
  target_item_type_ids: [],
} as unknown as RelationType;

const title = { fr: "Astérix le Gaulois" };
const itemConflict: ProposalConflict = {
  kind: "item",
  id: "e-v1",
  base: { number: 1, title, page_count: 44 },
  current: { number: 1, title, page_count: 46 },
  proposed: { number: 1, title, page_count: 48 },
};
const relationConflict: ProposalConflict = {
  kind: "relation",
  id: "r1",
  base: { order: 1 },
  current: { order: 2 },
  proposed: { order: 3 },
};
const payload: ProposalPayload = {
  items: [
    { id: "e-v1", item_type_id: volume.id, attributes: itemConflict.proposed! },
  ],
  relations: [
    {
      id: "r1",
      relation_type_id: containsVolume.id,
      source_item_id: "e-ed",
      target_item_id: "e-v1",
      attributes: { order: 3 },
    },
  ],
};

function mountConflicts(
  conflicts: ProposalConflict[],
  choices: Record<string, Record<string, "current" | "proposed">> = {},
  attachTo?: HTMLElement,
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(ProposalConflicts, {
    props: { conflicts, payload, choices },
    global: { plugins: [ElementPlus, router] },
    attachTo,
  });
}

describe("ProposalConflicts", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const metaTypes = useMetaTypes();
    metaTypes.itemTypes = [volume];
    metaTypes.relationTypes = [containsVolume];
  });

  it("montre, pour chaque champ changé des deux côtés, la valeur actuelle et la proposée", () => {
    const w = mountConflicts([itemConflict]);
    const link = w.find("a");
    expect(link.text()).toBe("1. Astérix le Gaulois");
    expect(link.attributes("href")).toBe("/items/e-v1");
    // Seul le nombre de pages a changé des deux côtés.
    expect(w.findAll('[data-test^="pick-current-"]')).toHaveLength(1);
    expect(w.text()).toContain("Nombre de pages");
    const current = w.find('[data-test="pick-current-page_count"]');
    const proposed = w.find('[data-test="pick-proposed-page_count"]');
    expect(current.text()).toBe("Actuel 46");
    expect(proposed.text()).toBe("Proposé 48");
    // La valeur proposée est retenue par défaut.
    expect(proposed.classes()).toContain("is-checked");
    expect(current.classes()).not.toContain("is-checked");
    expect(w.text()).not.toContain("supprimée depuis");
  });

  // Audit U-011 : le groupe n'avait pas de nom (« Actuel… 1 sur 2 » sans le champ) et perdait son rôle en `contents`.
  it("nomme chaque groupe de choix par le libellé de son champ, sans `display: contents`", async () => {
    const w = mountConflicts([itemConflict], {}, document.body);
    const group = w.get('[role="radiogroup"]');
    const name = w.element.querySelector(
      `[id="${group.attributes("aria-labelledby")}"]`,
    );
    expect(w.element.contains(name)).toBe(true);
    expect(name?.textContent).toBe("Nombre de pages");
    expect(group.classes()).not.toContain("contents!");
    await expectAccessible(w, "ProposalConflicts");
    w.unmount();
  });

  it("émet le choix du modérateur sans perdre les autres", async () => {
    const w = mountConflicts([itemConflict, relationConflict], {
      r1: { order: "current" },
    });
    expect(w.find('[data-test="pick-current-order"]').classes()).toContain(
      "is-checked",
    );
    await w.find('[data-test="pick-current-page_count"] input').setValue(true);
    expect(w.emitted("update:choices")).toEqual([
      [{ r1: { order: "current" }, "e-v1": { page_count: "current" } }],
    ]);
  });

  it("lit les libellés d'une relation dans son type, sans lien vers une fiche", () => {
    const w = mountConflicts([relationConflict]);
    expect(w.find("a").exists()).toBe(false);
    expect(w.text()).toContain("Ordre");
    expect(w.find('[data-test="pick-current-order"]').text()).toBe("Actuel 2");
    expect(w.find('[data-test="pick-proposed-order"]').text()).toBe(
      "Proposé 3",
    );
  });

  it("signale une fiche supprimée depuis la proposition", () => {
    const w = mountConflicts([{ ...itemConflict, current: null }]);
    expect(w.text()).toContain("supprimée depuis");
    expect(w.find('[data-test="pick-current-page_count"]').text()).toBe(
      "Actuel —",
    );
  });
});
