import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { useLang } from "@/composables/useLang";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ItemType, RelationType } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import { FREAKS } from "../../../tests/fixtures/freaks-plan";
import {
  freaksId,
  freaksProposal,
} from "../../../tests/fixtures/freaks-proposal";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import ProposalGraph from "./ProposalGraph.vue";

const types = (prefix: string) =>
  fixtures
    .filter((f) => f.id.startsWith(prefix))
    .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));
const volume = fixtures.find((f) => f.name === "Volume")!;
const linked = [{ id: "e1", item_type_id: volume.id, label: "1. Sangoku" }];

async function render(
  props: Partial<InstanceType<typeof ProposalGraph>["$props"]> = {},
) {
  const w = mount(ProposalGraph, {
    props: { payload: freaksProposal("e1"), linked, ...props },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const card = (w: Awaited<ReturnType<typeof render>>, title: string) =>
  w.findAll('[data-test="graph-card"]').find((c) => c.text().includes(title))!;

// Demande du mainteneur du 2026-12-30 : le relecteur voit où se range ce qu'on lui propose.
describe("ProposalGraph", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    const store = useMetaTypes();
    store.itemTypes = types("b") as unknown as ItemType[];
    store.relationTypes = types("c") as unknown as RelationType[];
    await useLang().setLang("fr");
  });

  it("dit ce qui est au catalogue et ce qui est modifié, et rien d'un item nouveau", async () => {
    const w = await render({
      base: { items: { [freaksId(FREAKS)]: { title: { fr: "Freaks" } } } },
    });
    expect(w.findAll('[data-test="graph-card"]')).toHaveLength(6);
    // La fiche du catalogue n'a que son libellé : pas de modèle vide à la place.
    expect(card(w, "1. Sangoku").text()).toContain("Déjà au catalogue");
    expect(w.text().match(/Modification/g)).toHaveLength(1);
    expect(card(w, "Rouge").text()).not.toMatch(/catalogue|Modification/);
    expect(w.find('[data-test="proposal-graph-unseen"]').exists()).toBe(false);
    await expectAccessible(w, "Graphe d'une proposition");

    await card(w, "1. Sangoku").trigger("click");
    expect(w.emitted("open")).toEqual([["e1"]]);
    w.unmount();
  });

  it("compte les items proposés que rien ne relie au graphe", async () => {
    const payload = freaksProposal();
    payload.items!.push({ ...payload.items![0]!, id: "isolé" });
    const w = await render({ payload, linked: undefined });
    expect(w.get('[data-test="proposal-graph-unseen"]').text()).toContain(
      "1 item proposé n'est pas relié",
    );
    w.unmount();
  });

  it("disparaît sans relation à montrer", async () => {
    const w = await render({ payload: { items: freaksProposal().items } });
    expect(w.text()).toBe("");
    w.unmount();
  });
});
