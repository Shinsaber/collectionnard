// Version 1.0, lot 8 : chaque dialogue de saisie se ferme d'un geste tant qu'on n'y a rien touché, et demande avant de
// perdre une saisie. Le garde G18 exige `:before-close` ; ce fichier vérifie ce que chaque dialogue tient pour une saisie.
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { answerConfirm, confirmMessage } from "../../tests/messageBox";
import { useMetaTypes } from "@/stores/metaTypes";

const page = vi.hoisted(() => (data: unknown[]) => async () => ({
  data,
  total: data.length,
}));
const collections = vi.hoisted(() => [] as unknown[]);
vi.mock("@/api/client", () => ({
  collectionApi: { list: page(collections) },
  friendApi: { list: page([{ id: "f", user: { username: "odile" } }]) },
  memberApi: { list: page([]) },
  itemTypeApi: { list: page([]) },
  itemApi: { list: page([]) },
  relationApi: { list: page([]) },
  shareLinkApi: { list: async () => [] },
  loanApi: {},
  giftApi: {},
  reportApi: {},
  recommendationApi: {},
  uploadApi: {},
  extractApiError: () => ({ message: "" }),
}));

import CollectionEditDialog from "./collection/CollectionEditDialog.vue";
import LoanDialog from "./collection/LoanDialog.vue";
import LotBatchEditDialog from "./collection/LotBatchEditDialog.vue";
import LotBatchMoveDialog from "./collection/LotBatchMoveDialog.vue";
import LotEditDialog from "./collection/LotEditDialog.vue";
import LotSplitDialog from "./collection/LotSplitDialog.vue";
import ReceiveGiftDialog from "./gifts/ReceiveGiftDialog.vue";
import ReserveDialog from "./gifts/ReserveDialog.vue";
import AddToCollectionDialog from "./item/AddToCollectionDialog.vue";
import RecommendDialog from "./item/RecommendDialog.vue";
import RelationCreateDialog from "./item/RelationCreateDialog.vue";
import RelationEditDialog from "./item/RelationEditDialog.vue";
import ReportDialog from "./review/ReportDialog.vue";
import CollectionShareDialog from "./sharing/CollectionShareDialog.vue";

const schemaOf = (name: string) =>
  fixtures.find((f) => f.name === name)!.schema;
const ownership = {
  id: "t1",
  name: "Ownership",
  attributes_schema: schemaOf("Ownership"),
};
const collection = (id: string) => ({
  id,
  name: `Collection ${id}`,
  collection_type_id: "t1",
  collection_type: ownership,
  item_count: 0,
  visibility: "private",
  hidden_fields: null,
});
collections.push(collection("c1"), collection("c2"));
const item = { id: "i1", item_type_id: "v", attributes: {} };
const lot = { id: "l1", quantity: 3, attributes: {}, item };
const contains = {
  id: "r1",
  name: "contains",
  attributes_schema: {
    type: "object",
    properties: { note: { type: "string" } },
  },
  source_item_type_ids: ["v"],
  target_item_type_ids: ["v"],
};
const relation = {
  id: "x",
  source_item_id: "i1",
  target_item_id: "i2",
  target_item: { ...item, id: "i2" },
  relation_type: contains,
  attributes: {},
};

const inDialog = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(`.el-dialog ${selector}`)!;

/** Écrit dans le premier champ qui répond au sélecteur. */
function type(selector: string, value: string) {
  return () => {
    const el = inDialog<HTMLInputElement>(selector);
    el.value = value;
    el.dispatchEvent(new Event("input"));
    el.dispatchEvent(new Event("change"));
  };
}
const click = (selector: string) => () => inDialog(selector).click();

const DIALOGS: [string, Component, Record<string, unknown>, () => void][] = [
  [
    "modifier une collection",
    CollectionEditDialog,
    { collection: collection("c1") },
    type("input", "Autre nom"),
  ],
  [
    "partager une collection",
    CollectionShareDialog,
    { collection: collection("c1") },
    click("input[type=checkbox]"),
  ],
  [
    "prêter",
    LoanDialog,
    { collectionId: "c1", lot, label: "X" },
    type("textarea", "Rendre avant Noël"),
  ],
  [
    "modifier un lot",
    LotEditDialog,
    { collectionId: "c1", lot, schema: schemaOf("Ownership") },
    type(".el-input-number input", "2"),
  ],
  [
    "scinder un lot",
    LotSplitDialog,
    { collectionId: "c1", lot, schema: schemaOf("Ownership") },
    type('[data-test="split-quantity"] input', "2"),
  ],
  [
    "modifier des lots",
    LotBatchEditDialog,
    { collectionId: "c1", lots: [lot], schema: contains.attributes_schema },
    type("textarea, input", "x"),
  ],
  [
    "déplacer des lots",
    LotBatchMoveDialog,
    { collection: collection("c1"), lots: [lot] },
    click("input[type=radio]"),
  ],
  [
    "réserver un cadeau",
    ReserveDialog,
    { collectionId: "c1", lot, label: "X" },
    type("textarea", "Pour Noël"),
  ],
  [
    "recevoir un cadeau",
    ReceiveGiftDialog,
    { collectionId: "c1", gift: { id: "g" }, label: "X" },
    () =>
      [...document.querySelectorAll<HTMLElement>(".el-dialog .el-radio input")]
        .slice(-1)[0]!
        .click(),
  ],
  [
    "ajouter à une collection",
    AddToCollectionDialog,
    { item, memberships: [] },
    click("input[type=radio]"),
  ],
  [
    "recommander",
    RecommendDialog,
    { itemId: "i1" },
    type("textarea", "Lis-le !"),
  ],
  ["signaler", ReportDialog, { reviewId: "r" }, click("input[type=radio]")],
  [
    "modifier une relation",
    RelationEditDialog,
    { item, relation },
    type("textarea, input", "x"),
  ],
];

let w: VueWrapper;
async function open(dialog: Component, props: Record<string, unknown>) {
  w = mount(dialog, {
    props: { ...props, visible: false },
    global: {
      plugins: [
        ElementPlus,
        createRouter({
          history: createMemoryHistory(),
          routes: [{ path: "/:any(.*)*", component: { template: "<p />" } }],
        }),
      ],
      stubs: { transition: false },
    },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
}
const closed = () =>
  vi.waitFor(() =>
    expect(w.emitted("update:visible")?.slice(-1)).toEqual([[false]]),
  );

describe("fermeture des dialogues de saisie", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    const types = useMetaTypes();
    types.relationTypes = [contains] as never;
    types.loadRelationTypes = (async () => {}) as never;
  });
  afterEach(() => w.unmount());

  it.each(DIALOGS)("%s", async (_name, dialog, props, edit) => {
    await open(dialog, props);
    inDialog(".el-dialog__headerbtn").click();
    await flushPromises();
    expect(confirmMessage()).toBeNull();
    await closed();
    w.unmount();

    await open(dialog, props);
    edit();
    await flushPromises();
    inDialog(".el-dialog__headerbtn").click();
    await answerConfirm(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.emitted("update:visible")).toBeUndefined();
    inDialog(".el-dialog__headerbtn").click();
    await answerConfirm(true);
    await closed();
  });

  it("créer une relation : un rang proposé d'office n'est pas une saisie", async () => {
    await open(RelationCreateDialog, { item, relations: [] });
    const vm = w.findAllComponents({ name: "ElSelect" });
    vm[0]!.vm.$emit("update:modelValue", "r1");
    vm[0]!.vm.$emit("change", "r1");
    await flushPromises();
    inDialog(".el-dialog__headerbtn").click();
    await flushPromises();
    expect(confirmMessage()).toBeNull();
    await closed();
  });
});
