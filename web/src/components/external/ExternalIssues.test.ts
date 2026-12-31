import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it } from "vitest";
import { useLang } from "@/composables/useLang";
import { useMetaTypes } from "@/stores/metaTypes";
import type {
  ExternalPlan,
  ImportError,
  ItemType,
  RelationType,
} from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import {
  prequelError,
  prequelPlan,
  PREQUEL,
  SAGA,
} from "../../../tests/fixtures/prequel-plan";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import ExternalIssues from "./ExternalIssues.vue";
import ExternalNodeEditDialog from "./ExternalNodeEditDialog.vue";

const types = (prefix: string) =>
  fixtures
    .filter((f) => f.id.startsWith(prefix))
    .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));

function render(
  errors: ImportError[],
  plan: ExternalPlan = prequelPlan,
  selected = plan.nodes.map((n) => n.key),
) {
  return mount(ExternalIssues, {
    props: {
      plan,
      selected,
      overrides: {},
      report: {
        dry_run: true,
        applied: false,
        counts: {},
        errors,
        item_ids: Object.fromEntries(plan.nodes.map((n) => [n.key, n.key])),
      },
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}
const itemError = (
  id: string,
  message = "attributes: refused",
): ImportError => ({
  entity: "items",
  index: 0,
  id,
  message,
});

describe("ExternalIssues", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    const store = useMetaTypes();
    store.itemTypes = types("b") as unknown as ItemType[];
    store.relationTypes = types("c") as unknown as RelationType[];
    await useLang().setLang("fr");
  });

  // Retour du mainteneur du 2026-12-30 : la simulation ne disait ni quelle relation bloquait, ni pourquoi.
  it("dit la relation refusée, sa cause, et la montre dans le graphe", async () => {
    const w = render([prequelError]);
    await flushPromises();
    const text = w.get('[data-test="external-issue"]').text();
    expect(text).toMatch(/Les Aventures\s+Contient l'œuvre\s+Le Préquel/);
    expect(text).toContain("Ordre : 0 · Valeur minimale : 1");
    expect(text).not.toContain("must be");

    // Le roman au départ, sa saga en rouge à gauche.
    const cards = w.findAll('[data-test="graph-card"]');
    expect(cards[0]!.text()).toContain("Le Préquel");
    expect(
      w.findAll('[data-test="graph-problem"]').map((x) => x.text()),
    ).toEqual(["Relation refusée"]);
    expect(w.findAll('[data-tone="danger"]')).toHaveLength(1);
    await expectAccessible(w, "Erreurs d'un import externe");

    // Chaque bout peut être laissé de côté.
    const out = w.findAll('[data-test="issue-exclude"]');
    expect(out.map((b) => b.text())).toEqual([
      "Ne pas importer Les Aventures",
      "Ne pas importer Le Préquel",
    ]);
    await out[0]!.trigger("click");
    expect(w.emitted("exclude")).toEqual([[SAGA]]);

    // Le graphe se recentre sur la saga.
    await w.get('[data-test="issue-show"]').trigger("click");
    expect(w.findAll('[data-test="graph-card"]')[0]!.text()).toContain(
      "Les Aventures",
    );
    w.unmount();
  });

  it("un item refusé se corrige depuis la liste ou sa fiche du graphe", async () => {
    const plan: ExternalPlan = {
      ...prequelPlan,
      nodes: prequelPlan.nodes.map((n) =>
        n.key === PREQUEL
          ? { ...n, attributes: { ...n.attributes, release_year: "bientôt" } }
          : n,
      ),
    };
    const w = render([itemError(PREQUEL), prequelError], plan);
    await flushPromises();
    const issues = w.findAll('[data-test="external-issue"]');
    expect(issues).toHaveLength(1); // la relation attend l'item
    expect(issues[0]!.text()).toContain("Roman : Le Préquel");
    expect(issues[0]!.text()).toMatch(
      /: bientôt · Type attendu : nombre entier/,
    );
    expect(issues[0]!.text()).toContain("1 relation de cet élément attend");
    const dialog = w.getComponent(ExternalNodeEditDialog);
    await w.get('[data-test="issue-edit"]').trigger("click");
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("node")?.key).toBe(PREQUEL);
    dialog.vm.$emit("save", PREQUEL, { title: { fr: "Corrigé" } });
    dialog.vm.$emit("restore", PREQUEL);
    expect(w.emitted("save")).toEqual([
      [PREQUEL, { title: { fr: "Corrigé" } }],
    ]);
    expect(w.emitted("restore")).toEqual([[PREQUEL]]);

    dialog.vm.$emit("update:visible", false);
    await flushPromises();
    await w.findAll('[data-test="graph-card"]')[1]!.trigger("click");
    expect(dialog.props("visible")).toBe(true);
    expect(dialog.props("node")?.key).not.toBe(PREQUEL);
    await flushPromises(); // le formulaire se monte avant de disparaître
    w.unmount();
  });

  it("un type que la relation n'admet pas est nommé", async () => {
    const store = useMetaTypes();
    store.relationTypes = store.relationTypes.map((r) => ({
      ...r,
      source_item_type_ids: ["other"],
      target_item_type_ids: ["other"],
    }));
    const w = render([prequelError]);
    await flushPromises();
    const text = w.text();
    expect(text).toContain("ne part pas d'un élément de type « Saga »");
    expect(text).toContain("ne mène pas à un élément de type « Roman »");
    w.unmount();
  });

  it("sans cause connue du front, le message du serveur est montré ; une erreur sans lieu n'a pas de graphe", async () => {
    const w = render([
      { entity: "file", index: -1, message: "unsupported file" },
    ]);
    await flushPromises();
    expect(w.text()).toContain("Message du serveur : unsupported file");
    expect(w.find('[data-test="graph-canvas"]').exists()).toBe(false);
    w.unmount();
  });

  it("au plafond du serveur, dit que la liste peut être incomplète", async () => {
    const w = render(Array.from({ length: 100 }, () => itemError(PREQUEL)));
    await flushPromises();
    expect(w.text()).toContain("que les 100 premières erreurs");
    w.unmount();
  });
});
