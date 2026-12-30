import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it } from "vitest";
import { useLang } from "@/composables/useLang";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ExternalPlan, ItemType, RelationType } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import {
  FREAKS,
  FREAKS_EDITION,
  freaksPlan,
  ROUGE,
  ROUGE_EDITION,
} from "../../../tests/fixtures/freaks-plan";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import ExternalNodeEditDialog from "./ExternalNodeEditDialog.vue";
import ExternalOverview from "./ExternalOverview.vue";
import ExternalPlanGraph from "./ExternalPlanGraph.vue";

const types = (prefix: string) =>
  fixtures
    .filter((f) => f.id.startsWith(prefix))
    .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));
const all = freaksPlan.nodes.map((n) => n.key);

async function render(
  plan: ExternalPlan = freaksPlan,
  selected = all,
  overrides = {},
) {
  const w = mount(ExternalOverview, {
    props: { plan, selected, overrides },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
type W = Awaited<ReturnType<typeof render>>;
const cards = (w: W) => w.findAll('[data-test="graph-card"]');

// Demande du mainteneur du 2026-12-30 : le graphe se montre aussi quand la simulation réussit.
describe("ExternalOverview", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    const store = useMetaTypes();
    store.itemTypes = types("b") as unknown as ItemType[];
    store.relationTypes = types("c") as unknown as RelationType[];
    await useLang().setLang("fr");
  });

  it("montre tout ce qui sera importé, sans rien signaler", async () => {
    const w = await render();
    expect(w.text()).toContain("Ce qui sera importé");
    expect(cards(w)).toHaveLength(all.length);
    expect(w.text()).not.toContain("Déjà au catalogue");
    expect(w.find('[data-test="graph-problem"]').exists()).toBe(false);
    expect(w.find('[data-tone="danger"]').exists()).toBe(false);
    expect(w.find('[data-test="plan-graph-unseen"]').exists()).toBe(false);
    await expectAccessible(w, "Graphe d'un import externe");
    w.unmount();
  });

  it("dit ce que le catalogue a déjà et ce qui y sera complété, correction comprise", async () => {
    const status: Record<string, "unchanged" | "update"> = {
      [FREAKS]: "unchanged",
      [FREAKS_EDITION]: "update",
      [ROUGE]: "unchanged",
    };
    const plan: ExternalPlan = {
      ...freaksPlan,
      nodes: freaksPlan.nodes.map((n) =>
        n.key in status
          ? { ...n, existing_item_id: n.key, status: status[n.key]! }
          : n,
      ),
    };
    const w = await render(plan, all, {
      [ROUGE]: { title: { fr: "Rouge, corrigé" } },
    });
    const text = (title: string) =>
      cards(w)
        .map((c) => c.text())
        .filter((x) => x.includes(title));
    expect(text("Rouge, corrigé")[0]).toContain("À compléter");
    expect(text("Freaks' squeele")[0]).toContain("À compléter");
    expect(w.text().match(/Déjà au catalogue/g)).toHaveLength(1);
    w.unmount();
  });

  it("une fiche ouvre la correction de son item, transmise à la page", async () => {
    const w = await render();
    const card = cards(w).find((c) => c.text().includes("Rouge"))!;
    await card.trigger("click");
    const dialog = w.getComponent(ExternalNodeEditDialog);
    expect(dialog.props("visible")).toBe(true);
    const key = dialog.props("node")!.key;
    expect([ROUGE, ROUGE_EDITION]).toContain(key);
    dialog.vm.$emit("save", key, { title: { fr: "Corrigé" } });
    dialog.vm.$emit("restore", key);
    expect(w.emitted("save")).toEqual([[key, { title: { fr: "Corrigé" } }]]);
    expect(w.emitted("restore")).toEqual([[key]]);
    await flushPromises(); // le formulaire se monte avant de disparaître
    w.unmount();
  });

  it("compte les items cochés que rien ne relie au graphe", async () => {
    // Sans l'univers, les deux œuvres ne se voient pas l'une l'autre.
    const w = await render(freaksPlan, all.slice(0, 4));
    expect(cards(w)).toHaveLength(2);
    expect(w.get('[data-test="plan-graph-unseen"]').text()).toContain(
      "2 éléments cochés ne sont pas reliés",
    );
    w.unmount();
  });

  it("ne montre rien quand l'import n'a aucune relation", async () => {
    const w = await render(freaksPlan, [FREAKS]);
    expect(w.findComponent(ExternalPlanGraph).exists()).toBe(false);
    expect(w.text()).toBe("");
    w.unmount();
  });
});
