import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSelection, type Overrides } from "@/lib/externalPlan";
import { useMetaTypes } from "@/stores/metaTypes";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { dragonBallPlan } from "../../../tests/fixtures/external-plan";
import { folioPlan } from "../../../tests/fixtures/folio-plan";
import { freaksPlan, ROUGE_EDITION } from "../../../tests/fixtures/freaks-plan";
import ExternalPlacementDialog from "./ExternalPlacementDialog.vue";

vi.mock("@/api/client", () => {
  const list = (prefix: string) => async () => {
    const data = fixtures
      .filter((f) => f.id.startsWith(prefix))
      .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));
    return { data, total: data.length, page: 1, per_page: 100 };
  };
  return {
    extractApiError: () => ({ message: "" }),
    itemApi: { list: async () => ({ data: [], total: 0 }) },
    itemTypeApi: { list: list("b") },
    relationTypeApi: { list: list("c") },
  };
});

import ExternalPlanView from "./ExternalPlanView.vue";

const REPRINT = "bnf:cb43462118n"; // autre notice au numéro 2, décoché par défaut
const VOLUMES = ["bnf:cb356004006", "bnf:cb356004068", REPRINT];
const selected = defaultSelection(dragonBallPlan);

async function mountPlan(
  modelValue: string[] = selected,
  overrides: Overrides = {},
) {
  const metaTypes = useMetaTypes();
  await Promise.all([metaTypes.loadItemTypes(), metaTypes.loadRelationTypes()]);
  const w = mount(ExternalPlanView, {
    props: {
      plan: dragonBallPlan,
      modelValue,
      overrides,
      connector: "bd-manga",
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
type Plan = Awaited<ReturnType<typeof mountPlan>>;

function button(w: Plan, text: string) {
  const b = w.findAll("button").find((x) => x.text() === text);
  if (!b) throw new Error(`no button « ${text} »`);
  return b;
}
const rowOf = (w: Plan, label: string) =>
  w.findAll("tbody tr").find((r) => r.find(".font-medium").text() === label)!;
const lastSelection = (w: Plan) => {
  const all = w.emitted("update:modelValue") as [string[]][];
  return all[all.length - 1]![0];
};

/** Ouvre la correction d'un nœud et saisit son numéro. */
async function correctNumber(w: Plan, label: string, value: string) {
  await rowOf(w, label).find('[data-test="edit-node"]').trigger("click");
  await flushPromises();
  const numberLabel = [...document.body.querySelectorAll("label")].find((l) =>
    l.textContent?.trim().startsWith("Numéro"),
  )!;
  const input = document.body.querySelector<HTMLInputElement>(
    `#${numberLabel.htmlFor}`,
  )!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await flushPromises();
}
const dialogButton = (text: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === text,
  );

describe("ExternalPlanView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("regroupe l'œuvre et ses auteurs, puis chaque édition avec ses éditeurs et ses tomes", async () => {
    const w = await mountPlan();
    const text = w.text();
    expect(text).toContain("récupérées le 11/10/2026");
    expect(text).toContain("Œuvre, univers et auteurs");
    expect(text).toContain("Édition : Dragon Ball");
    expect(text).toContain("Tomes (3)");
    expect(w.findAll('[data-test="plan-edition"]')).toHaveLength(1);
    // Rôles de la relation au parent, traduits (x-enum-labels de credited).
    expect(rowOf(w, "Akira Toriyama").text()).toContain("Auteur, Dessin");
    expect(rowOf(w, "Glénat").text()).toContain("À compléter");
    expect(rowOf(w, "2. Dragon Ball").text()).toContain("Même numéro");
    // Rang porté par le lien : le numéro d'un épisode n'est que là. Pas sur l'œuvre ni ses auteurs.
    expect(rowOf(w, "1. Sangoku").find('[data-test="node-rank"]').text()).toBe(
      "#1",
    );
    expect(
      rowOf(w, "Akira Toriyama").find('[data-test="node-rank"]').exists(),
    ).toBe(false);
    expect(w.find('[data-test="plan-count"]').text()).toBe(
      "Sélection : 6 / 7 (dont 5 à écrire)",
    );
  });

  // Décision du 2026-12-27 : un épisode au numéro incertain est décoché, et dit pourquoi.
  it("signale un numéro à vérifier", async () => {
    const w = await mountPlan();
    await w.setProps({
      plan: {
        ...dragonBallPlan,
        nodes: dragonBallPlan.nodes.map((n) =>
          n.note ? { ...n, note: "numbering" as const } : n,
        ),
      },
    });
    expect(rowOf(w, "2. Dragon Ball").text()).toContain("Numéro à vérifier");
  });

  // Origine : relecture de la documentation de la 1.0. L'aperçu se fait sans TVmaze quand elle ne répond pas.
  it("dit la source d'appoint qui n'a pas répondu", async () => {
    const w = await mountPlan();
    expect(w.find('[data-test="plan-unavailable"]').exists()).toBe(false);
    await w.setProps({
      plan: { ...dragonBallPlan, unavailable_sources: ["tvmaze"] },
    });
    const alert = w.get('[data-test="plan-unavailable"]');
    expect(alert.find('[role="alert"]').exists()).toBe(true);
    expect(alert.text()).toContain("TVmaze ne répond pas");
  });

  // Version 1.0, lot 8e.
  it("montre la collection d'éditeur avec les premiers numéros de ses tomes", async () => {
    const w = await mountPlan([]);
    await w.setProps({ plan: folioPlan });
    await flushPromises();
    const row = rowOf(w, "Presses pocket");
    expect(row.get('[data-test="node-rank"]').text()).toBe(
      "#6097, 6098, 6099…",
    );
  });

  it("coche et décoche un nœud", async () => {
    const w = await mountPlan();
    const reprint = rowOf(w, "2. Dragon Ball").find('input[type="checkbox"]');
    expect((reprint.element as HTMLInputElement).checked).toBe(false);
    await reprint.setValue(true);
    expect(lastSelection(w)).toEqual([...selected, REPRINT]);

    await rowOf(w, "Glénat").find('input[type="checkbox"]').setValue(false);
    expect(lastSelection(w)).toEqual(
      selected.filter((k) => k !== "publisher:glénat"),
    );
  });

  it("coche ou décoche tous les tomes d'une édition, sans toucher au reste", async () => {
    const w = await mountPlan();
    await button(w, "Tout décocher").trigger("click");
    expect(lastSelection(w)).toEqual(
      selected.filter((k) => !VOLUMES.includes(k)),
    );
    await button(w, "Tout cocher").trigger("click");
    expect([...lastSelection(w)].sort()).toEqual(
      [...new Set([...selected, ...VOLUMES])].sort(),
    );
  });

  it("une correction est émise et coche le nœud corrigé", async () => {
    const w = await mountPlan();
    await correctNumber(w, "2. Dragon Ball", "3");
    expect(document.body.textContent).toContain("Corriger « 2. Dragon Ball »");
    dialogButton("Appliquer")!.click();
    await flushPromises();
    expect(w.emitted("update:overrides")).toEqual([
      [{ [REPRINT]: { number: 3, title: { fr: "Dragon Ball" } } }],
    ]);
    expect(lastSelection(w)).toEqual([...selected, REPRINT]);
  });

  it("corriger un nœud déjà coché ne change pas la sélection", async () => {
    const w = await mountPlan();
    await correctNumber(w, "1. Sangoku", "10");
    dialogButton("Appliquer")!.click();
    await flushPromises();
    expect(w.emitted("update:overrides")).toEqual([
      [{ "bnf:cb356004006": { number: 10, title: { fr: "Sangoku" } } }],
    ]);
    expect(w.emitted("update:modelValue")).toBeUndefined();
  });

  it("affiche un nœud corrigé, et le rétablit à la demande", async () => {
    const overrides = {
      [REPRINT]: { number: 3, title: { fr: "Dragon Ball" } },
      "wikidata:Q208582": { first_name: "Akira", last_name: "Toriyama" },
    };
    const w = await mountPlan([...selected, REPRINT], overrides);
    const row = rowOf(w, "3. Dragon Ball");
    expect(row.text()).toContain("Corrigé");
    expect(rowOf(w, "1. Sangoku").text()).not.toContain("Corrigé");
    // Personne à jour mais corrigée : elle sera écrite.
    expect(w.find('[data-test="plan-count"]').text()).toBe(
      "Sélection : 7 / 7 (dont 7 à écrire)",
    );

    await row.find('[data-test="edit-node"]').trigger("click");
    await flushPromises();
    dialogButton("Rétablir la proposition")!.click();
    await flushPromises();
    expect(w.emitted("update:overrides")).toEqual([
      [{ "wikidata:Q208582": overrides["wikidata:Q208582"] }],
    ]);
    expect(w.emitted("update:modelValue")).toBeUndefined();
  });

  // Version 1.0, lot 8d.
  it("montre l'œuvre de chaque édition et l'univers, et transmet le choix", async () => {
    const w = await mountPlan();
    // Un connecteur qui ne le propose pas n'en montre rien.
    expect(w.find('[data-test="place-edition"]').exists()).toBe(false);

    await w.setProps({
      plan: freaksPlan,
      modelValue: defaultSelection(freaksPlan),
    });
    const names = w
      .findAll('[data-test="place-edition"] [data-test="placement-name"]')
      .map((n) => n.text());
    expect(names).toEqual(["Freaks' Squeele", "Rouge"]);
    expect(w.get('[data-test="place-universe"]').text()).toContain(
      "Freaks' Squeele",
    );

    const dialog = w.findComponent(ExternalPlacementDialog);
    await w.findAll('[data-test="place-edition"] button')[1]!.trigger("click");
    expect(dialog.props("edition")?.key).toBe(ROUGE_EDITION);
    dialog.vm.$emit("save", {});
    await w.get('[data-test="place-universe"] button').trigger("click");
    expect(dialog.props("edition")).toBeNull();
    dialog.vm.$emit("save", { title: "Label 619" });
    expect(w.emitted("place")).toEqual([
      [ROUGE_EDITION, {}],
      [null, { title: "Label 619" }],
    ]);
  });
});
