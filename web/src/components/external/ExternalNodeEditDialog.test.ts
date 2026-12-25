import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExternalNode } from "@/api/types";
import { useMetaTypes } from "@/stores/metaTypes";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import { answerConfirm } from "../../../tests/messageBox";
import { dragonBallPlan } from "../../../tests/fixtures/external-plan";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
  itemTypeApi: {
    list: async () => {
      const data = fixtures
        .filter((f) => f.id.startsWith("b"))
        .map((f) => ({ id: f.id, name: f.name, attributes_schema: f.schema }));
      return { data, total: data.length, page: 1, per_page: 100 };
    },
  },
}));

import ExternalNodeEditDialog from "./ExternalNodeEditDialog.vue";

// Autre notice au numéro 2 (Volume, paquet books) : numéro et titre requis, ISBN à motif.
const reprint = dragonBallPlan.nodes.find(
  (n) => n.key === "bnf:cb43462118n",
) as ExternalNode;

async function openDialog(
  current: Record<string, unknown> = structuredClone(reprint.attributes),
  corrected = false,
) {
  await useMetaTypes().loadItemTypes();
  const w = mount(ExternalNodeEditDialog, {
    props: { visible: false, node: reprint, current, corrected },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

const body = () => document.body;
function button(text: string) {
  const b = [...body().querySelectorAll<HTMLButtonElement>("button")].find(
    (x) => x.textContent?.trim() === text,
  );
  if (!b) throw new Error(`no button « ${text} »`);
  return b;
}
/** Champ du formulaire désigné par son libellé (`label for`). */
function field(label: string) {
  const l = [...body().querySelectorAll("label")].find((x) =>
    x.textContent?.trim().startsWith(label),
  );
  if (!l) throw new Error(`no label « ${label} »`);
  return body().querySelector<HTMLInputElement>(`#${l.htmlFor}`)!;
}
async function type(label: string, value: string) {
  const input = field(label);
  input.value = value;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await flushPromises();
}

describe("ExternalNodeEditDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("ouvre le formulaire du type, titré par le libellé du nœud", async () => {
    const w = await openDialog();
    expect(body().textContent).toContain("Corriger « 2. Dragon Ball »");
    expect(field("Numéro").value).toBe("2");
    // Pas de correction en cours : rien à rétablir.
    expect(
      [...body().querySelectorAll("button")].some(
        (b) => b.textContent?.trim() === "Rétablir la proposition",
      ),
    ).toBe(false);
    w.unmount();
  });

  it("« Appliquer » reste grisé tant que rien n'a changé", async () => {
    const w = await openDialog();
    expect(button("Appliquer").disabled).toBe(true);
    await type("Numéro", "3");
    expect(button("Appliquer").disabled).toBe(false);
    await type("Numéro", "2");
    expect(button("Appliquer").disabled).toBe(true);
    w.unmount();
  });

  it("travaille sur une copie : l'aperçu ne change pas avant « Appliquer », puis reçoit la correction", async () => {
    const current = structuredClone(reprint.attributes);
    const w = await openDialog(current);
    await type("Numéro", "3");
    expect(current).toEqual({ number: 2, title: { fr: "Dragon Ball" } });
    expect(w.emitted("save")).toBeUndefined();

    button("Appliquer").click();
    await flushPromises();
    expect(w.emitted("save")).toEqual([
      ["bnf:cb43462118n", { number: 3, title: { fr: "Dragon Ball" } }],
    ]);
    expect(w.emitted("update:visible")).toEqual([[false]]);
    expect(current.number).toBe(2);
    // Copie profonde : même les objets imbriqués (titre par langue) ne sont pas partagés.
    const [, saved] = w.emitted("save")![0] as [string, typeof current];
    expect(saved.title).not.toBe(current.title);
    w.unmount();
  });

  it("refuse une saisie invalide : rien n'est appliqué", async () => {
    const w = await openDialog();
    await type("ISBN", "123");
    button("Appliquer").click();
    await flushPromises();
    expect(w.emitted("save")).toBeUndefined();
    expect(w.emitted("update:visible")).toBeUndefined();
    expect(body().querySelector('[role="alert"]')).not.toBeNull();
    w.unmount();
  });

  it("annuler referme sans rien appliquer, et la réouverture repart de l'aperçu", async () => {
    const w = await openDialog();
    await type("Numéro", "5");
    button("Annuler").click();
    // Version 1.0, lot 8 : une correction saisie ne se perd qu'après confirmation.
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.emitted("update:visible")).toEqual([[false]]),
    );
    expect(w.emitted("save")).toBeUndefined();

    await w.setProps({ visible: false });
    await w.setProps({ visible: true });
    await flushPromises();
    expect(field("Numéro").value).toBe("2");
    expect(button("Appliquer").disabled).toBe(true);
    w.unmount();
  });

  it("un nœud corrigé peut revenir à la proposition des sources", async () => {
    const w = await openDialog(
      { number: 3, title: { fr: "Dragon Ball" } },
      true,
    );
    expect(field("Numéro").value).toBe("3");
    button("Rétablir la proposition").click();
    expect(w.emitted("restore")).toEqual([["bnf:cb43462118n"]]);
    expect(w.emitted("update:visible")).toEqual([[false]]);
    expect(w.emitted("save")).toBeUndefined();
    w.unmount();
  });
});
