import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, ItemRelation, RelationType } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

const update = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  relationApi: { update },
  extractApiError: () => ({ message: "" }),
}));

import RelationEditDialog from "./RelationEditDialog.vue";

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;

function relationType(name: string): RelationType {
  const f = fixture(name);
  return {
    id: f.id,
    name,
    source_item_type_ids: [],
    target_item_type_ids: [],
    attributes_schema: f.schema as Record<string, unknown>,
    created_at: "",
    updated_at: "",
  };
}
function item(id: string, type: string, attributes: Record<string, unknown>) {
  const f = fixture(type);
  return {
    id,
    item_type_id: f.id,
    item_type: {
      id: f.id,
      name: type,
      attributes_schema: f.schema as Record<string, unknown>,
      display_order: 100,
      review_type_id: null,
      created_at: "",
      updated_at: "",
    },
    attributes,
    created_at: "",
    updated_at: "",
  } as Item;
}

const edition = item("e-ed", "Edition", {
  title: { fr: "Astérix, édition 2024" },
});
const volume = item("e-v1", "Volume", {
  number: 1,
  title: { fr: "Astérix le Gaulois" },
});

function relation(type: RelationType, attributes: Record<string, unknown>) {
  return {
    id: "r1",
    relation_type_id: type.id,
    relation_type: type,
    source_item_id: edition.id,
    source_item: edition,
    target_item_id: volume.id,
    target_item: volume,
    attributes,
    created_at: "",
    updated_at: "",
  } as ItemRelation;
}
const containsVolume = relation(relationType("contains_volume"), { order: 1 });

async function openDialog(
  rel: ItemRelation = containsVolume,
  from: Item = volume,
) {
  const w = mount(RelationEditDialog, {
    props: { visible: false, relation: rel, item: from },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

const dialog = () => document.body.querySelector(".el-dialog")!;
const saveButton = () =>
  [
    ...dialog().querySelectorAll<HTMLButtonElement>(
      ".el-dialog__footer button",
    ),
  ].find((b) => b.textContent?.includes("Enregistrer"))!;
async function setOrder(value: string) {
  const input = dialog().querySelector<HTMLInputElement>(
    ".el-input-number input",
  )!;
  input.value = value;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await flushPromises();
}

describe("RelationEditDialog", () => {
  beforeEach(() => {
    update.mockReset().mockResolvedValue({});
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("nomme le type et l'autre item, préremplit les attributs, « Enregistrer » grisé sans changement", async () => {
    const w = await openDialog();
    expect(dialog().querySelector(".el-tag")?.textContent?.trim()).toBe(
      "Contient le tome",
    );
    // Vue depuis le tome : l'autre item est l'édition.
    expect(dialog().textContent).toContain("Astérix, édition 2024");
    expect(
      dialog().querySelector<HTMLInputElement>(".el-input-number input")!.value,
    ).toBe("1");
    expect(saveButton().disabled).toBe(true);
    w.unmount();
  });

  it("nomme la cible quand la relation est vue depuis sa source", async () => {
    const w = await openDialog(containsVolume, edition);
    expect(dialog().textContent).toContain("1. Astérix le Gaulois");
    w.unmount();
  });

  it("enregistre les attributs modifiés et ferme le dialogue", async () => {
    const w = await openDialog();
    await setOrder("4");
    expect(saveButton().disabled).toBe(false);
    saveButton().click();
    await flushPromises();
    expect(update).toHaveBeenCalledWith("r1", { attributes: { order: 4 } });
    expect(w.emitted("update:visible")).toEqual([[false]]);
    expect(w.emitted("updated")).toHaveLength(1);
    w.unmount();
  });

  it("signale un refus du serveur sans fermer le dialogue", async () => {
    update.mockRejectedValue(new Error("422"));
    const w = await openDialog();
    await setOrder("4");
    saveButton().click();
    await flushPromises();
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("update:visible")).toBeUndefined();
    expect(w.emitted("updated")).toBeUndefined();
    w.unmount();
  });

  it("dit qu'un type sans attributs n'a rien à modifier", async () => {
    const w = await openDialog(relation(relationType("published_as"), {}));
    expect(dialog().textContent).toContain(
      "Ce type de relation n'a pas d'attributs modifiables.",
    );
    expect(dialog().querySelector("label")).toBeNull();
    expect(saveButton().disabled).toBe(true);
    w.unmount();
  });
});
