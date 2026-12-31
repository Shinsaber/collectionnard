import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ItemType, Proposal, ProposalPayload } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

vi.mock("@/api/client", () => ({
  extractApiError: () => ({ message: "" }),
}));

import { ROUGE } from "../../../tests/fixtures/freaks-plan";
import {
  freaksId,
  freaksProposal,
} from "../../../tests/fixtures/freaks-proposal";
import ProposalGraph from "./ProposalGraph.vue";
import ProposalChanges from "./ProposalChanges.vue";

const volumeFixture = fixtures.find((f) => f.name === "Volume")!;
const volume: ItemType = {
  id: volumeFixture.id,
  name: "Volume",
  attributes_schema: volumeFixture.schema as Record<string, unknown>,
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
};

const before = { number: 1, title: { fr: "Astérix le Gaulois" } };
const payload: ProposalPayload = {
  format: "colec",
  version: 1,
  items: [
    {
      id: "e-v1",
      item_type_id: volume.id,
      attributes: { ...before, page_count: 48 },
    },
    {
      id: "new-1",
      item_type_id: volume.id,
      attributes: { number: 2, title: { fr: "La Serpe d'or" } },
    },
  ],
  relations: [
    {
      id: "r-new",
      relation_type_id: "c0000000-0000-0000-0000-000000000015",
      source_item_id: "e-ed",
      target_item_id: "new-1",
      attributes: { order: 2 },
    },
  ],
};
const base: Proposal["base"] = { items: { "e-v1": before } };

function mountChanges(
  props: Partial<InstanceType<typeof ProposalChanges>["$props"]> = {},
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(ProposalChanges, {
    props: { payload, base, ...props },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
}

const entries = (w: ReturnType<typeof mountChanges>) =>
  w.findAll('[data-test="proposal-item"]');
const rows = (entry: ReturnType<typeof entries>[number]) =>
  entry
    .findAll("dt")
    .map((dt, i) => [dt.text(), entry.findAll("dd")[i]!.text()]);

/** Champ « Numéro » du dialogue de correction. */
function numberInput() {
  const label = [...document.body.querySelectorAll(".el-dialog label")].find(
    (l) => l.textContent?.trim().startsWith("Numéro"),
  )!;
  return document.body.querySelector<HTMLInputElement>(
    `input[id="${label.getAttribute("for")}"]`,
  )!;
}
async function setNumber(value: string) {
  const input = numberInput();
  input.value = value;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await flushPromises();
}
const dialogButton = (text: string) =>
  [
    ...document.body.querySelectorAll<HTMLElement>(".el-dialog__footer button"),
  ].find((b) => b.textContent?.includes(text))!;

describe("ProposalChanges", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useMetaTypes().itemTypes = [volume];
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("distingue l'item modifié, avec ses différences, de l'item créé", () => {
    const w = mountChanges();
    const [updated, created] = entries(w);

    expect(updated!.text()).toContain("Modification · Tome");
    const link = updated!.find("a");
    expect(link.text()).toBe("1. Astérix le Gaulois");
    expect(link.attributes("href")).toBe("/items/e-v1");
    expect(rows(updated!)).toEqual([["Nombre de pages", "— → 48"]]);
    expect(updated!.find("del").text()).toBe("—");

    expect(created!.text()).toContain("Nouvel item · Tome");
    expect(created!.find("a").exists()).toBe(false);
    expect(created!.find("del").exists()).toBe(false);
    expect(rows(created!).map(([k]) => k)).toEqual(["Numéro", "Titre"]);

    expect(w.text()).toContain("Relations (1)");
    expect(w.find('[data-test^="edit-entry-"]').exists()).toBe(false);
  });

  it("dit qu'un item n'a aucun champ changé", () => {
    const w = mountChanges({
      payload: {
        items: [{ id: "e-v1", item_type_id: volume.id, attributes: before }],
      },
    });
    expect(entries(w)[0]!.text()).toContain("Aucun champ changé.");
    expect(w.text()).not.toContain("Relations");
  });

  // Audit S-031 : une proposition effaçait des étiquettes sans que l'écran le dise.
  it("montre les étiquettes ajoutées ou retirées, et se tait quand la proposition n'en dit rien", () => {
    const item = { id: "e-v1", item_type_id: volume.id, attributes: before };
    const tagged = {
      items: { "e-v1": before },
      tags: { "e-v1": ["bd", "humour"] },
    };
    const change = (tags?: string[]) =>
      mountChanges({
        payload: { items: [{ ...item, tags }] },
        base: tagged,
      }).find('[data-test="proposal-tags"]');
    expect(change([]).text()).toMatch(/bd, humour\s*→\s*—/);
    expect(change(["BD ", "humour", "gaulois"]).text()).toMatch(
      /→\s*bd, gaulois, humour/,
    );
    expect(change(["humour", "bd"]).exists()).toBe(false);
    expect(change(undefined).exists()).toBe(false);
  });

  it("corrige un item et émet la charge modifiée", async () => {
    const w = mountChanges({ editable: true });
    await w.find('[data-test="edit-entry-1"]').trigger("click");
    await flushPromises();
    expect(numberInput().value).toBe("2");
    await setNumber("3");
    dialogButton("Enregistrer").click();
    await flushPromises();
    const emitted = w.emitted("update:payload")!;
    expect(emitted).toHaveLength(1);
    expect(emitted[0]![0]).toEqual({
      ...payload,
      items: [
        payload.items![0],
        {
          ...payload.items![1],
          attributes: { number: 3, title: { fr: "La Serpe d'or" } },
        },
      ],
    });
    w.unmount();
  });

  it("refuse une correction qui vide le numéro et le titre du tome (un des deux est requis)", async () => {
    const w = mountChanges({ editable: true });
    await w.find('[data-test="edit-entry-1"]').trigger("click");
    await flushPromises();
    await setNumber("");
    const title = document.body.querySelector<HTMLInputElement>(
      '.el-dialog [data-field="title"] input, .el-dialog [data-field="title"] textarea',
    )!;
    title.value = "";
    title.dispatchEvent(new Event("input"));
    await flushPromises();
    dialogButton("Enregistrer").click();
    await flushPromises();
    expect(w.emitted("update:payload")).toBeUndefined();
    expect(
      document.body.querySelector('.el-dialog [role="alert"]')?.textContent,
    ).toBe("Renseignez au moins un de ces champs : Numéro, Titre");
    w.unmount();
  });

  it("à plusieurs relations, le graphe mène au détail d'un item proposé ou à la fiche du catalogue", async () => {
    expect(mountChanges().find('[data-test="proposal-graph"]').exists()).toBe(
      false,
    );
    document.body.innerHTML = "";
    const w = mountChanges({
      payload: freaksProposal("e1"),
      base: undefined,
      linked: [{ id: "e1", item_type_id: volume.id, label: "Au catalogue" }],
    });
    const graph = w.getComponent(ProposalGraph);
    graph.vm.$emit("open", freaksId(ROUGE));
    expect(document.activeElement).toBe(entries(w)[2]!.element);
    graph.vm.$emit("open", "e1");
    await flushPromises();
    expect(w.vm.$router.currentRoute.value.path).toBe("/items/e1");
    w.unmount();
  });
});
