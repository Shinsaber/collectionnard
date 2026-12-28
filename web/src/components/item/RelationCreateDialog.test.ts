import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { slowly } from "../../../tests/slowApi";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Item, ItemRelation, ItemType, RelationType } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

const api = vi.hoisted(() => ({
  relationTypes: vi.fn(),
  items: vi.fn(),
  relations: vi.fn(),
  create: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  relationTypeApi: { list: api.relationTypes },
  itemApi: { list: api.items, relations: api.relations },
  relationApi: { create: api.create },
  extractApiError: () => ({ message: "" }),
}));

import RelationCreateDialog from "./RelationCreateDialog.vue";

// Types des paquets de domaine : schémas de la fixture, sources et cibles du paquet `books` / `music`.
const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const B = (n: string) => `b0000000-0000-0000-0000-0000000000${n}`;

function itemType(name: string): ItemType {
  const f = fixture(name);
  return {
    id: f.id,
    name,
    attributes_schema: f.schema as Record<string, unknown>,
    display_order: 100,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}
function relationType(
  name: string,
  sources: string[],
  targets: string[],
): RelationType {
  const f = fixture(name);
  return {
    id: f.id,
    name,
    source_item_type_ids: sources,
    target_item_type_ids: targets,
    attributes_schema: f.schema as Record<string, unknown>,
    created_at: "",
    updated_at: "",
  };
}

const publishedAs = relationType(
  "published_as",
  [B("12"), B("13"), B("18")],
  [B("14")],
);
const credited = relationType(
  "credited",
  [B("12"), B("13"), B("14"), B("18")],
  [B("16")],
);
const containsVolume = relationType("contains_volume", [B("14")], [B("15")]);
const containsTrack = relationType("contains_track", [B("22")], [B("23")]);

function item(id: string, type: string, attributes: Record<string, unknown>) {
  const it = itemType(type);
  return {
    id,
    item_type_id: it.id,
    item_type: it,
    attributes,
    created_at: "",
    updated_at: "",
  } as Item;
}

const edition = item("e-ed", "Edition", {
  title: { fr: "Astérix, édition 2024" },
});
const vol1 = item("e-v1", "Volume", {
  number: 1,
  title: { fr: "Astérix le Gaulois" },
});
const vol2 = item("e-v2", "Volume", {
  number: 2,
  title: { fr: "La Serpe d'or" },
});
const manga = item("e-mg", "Manga", { title: { fr: "One Piece" } });
const goscinny = item("e-p1", "Person", {
  first_name: "René",
  last_name: "Goscinny",
});

/** vol2 est déjà dans l'édition : il ne doit plus être proposé. */
const existing = [
  {
    id: "r1",
    relation_type_id: containsVolume.id,
    source_item_id: edition.id,
    target_item_id: vol2.id,
    attributes: { order: 2 },
    created_at: "",
    updated_at: "",
  } as ItemRelation,
];

const page = <T>(data: T[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 100,
  total_pages: 1,
});

async function openDialog() {
  const w = mount(RelationCreateDialog, {
    props: { visible: false, item: edition, relations: existing },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await w.setProps({ visible: true });
  await flushPromises();
  return w;
}

const body = () => document.body;
/** Options d'une liste déroulante (rendues dans `body`), par leur texte. */
const optionTexts = () =>
  [...body().querySelectorAll(".el-select-dropdown__item")].map((o) =>
    o.textContent?.trim(),
  );
async function pick(text: string) {
  const option = [
    ...body().querySelectorAll<HTMLElement>(".el-select-dropdown__item"),
  ].find((o) => o.textContent?.trim().endsWith(text));
  expect(option, `option « ${text} »`).toBeDefined();
  option!.click();
  await flushPromises();
}
const createButton = () =>
  [
    ...body().querySelectorAll<HTMLButtonElement>(".el-dialog__footer button"),
  ].find((b) => b.textContent?.includes("Créer"))!;

describe("RelationCreateDialog", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.relationTypes.mockResolvedValue(
      page([publishedAs, credited, containsVolume, containsTrack]),
    );
    api.items.mockImplementation(({ item_type_id }: { item_type_id: string }) =>
      Promise.resolve(
        page(
          {
            [B("15")]: [vol1, vol2],
            [B("12")]: [manga],
            [B("16")]: [goscinny],
          }[item_type_id] ?? [],
        ),
      ),
    );
    api.create.mockResolvedValue({ id: "r2" });
    api.relations.mockResolvedValue(page(existing));
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("ne propose que les types de relation qui touchent le type de l'item", async () => {
    const w = await openDialog();
    expect(api.relationTypes).toHaveBeenCalled();
    expect(optionTexts()).toEqual([
      "Publiée en",
      "Crédits",
      "Contient le tome",
    ]);
    expect(optionTexts()).not.toContain("Contient la piste");
    expect(createButton().disabled).toBe(true);
    w.unmount();
  });

  it("crée une relation sortante avec ses attributs, sans reproposer un item déjà lié", async () => {
    const w = await openDialog();
    await pick("Contient le tome");
    expect(api.items).toHaveBeenCalledWith({
      item_type_id: B("15"),
      search: undefined,
      per_page: 50,
    });
    expect(optionTexts()).toContain("Tome1. Astérix le Gaulois");
    expect(optionTexts().some((o) => o?.includes("La Serpe d'or"))).toBe(false);
    // Un seul sens possible : il est choisi d'office.
    expect(optionTexts()).toContain("→ sortant (cet item est la source)");
    expect(optionTexts()).not.toContain("← entrant (cet item est la cible)");

    await pick("1. Astérix le Gaulois");
    const order = body().querySelector<HTMLInputElement>(
      ".el-dialog .el-input-number input",
    )!;
    order.value = "3";
    order.dispatchEvent(new Event("input"));
    order.dispatchEvent(new Event("change"));
    await flushPromises();
    expect(createButton().disabled).toBe(false);
    createButton().click();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith({
      relation_type_id: containsVolume.id,
      source_item_id: edition.id,
      target_item_id: vol1.id,
      attributes: { order: 3 },
    });
    expect(w.emitted("update:visible")).toEqual([[false]]);
    expect(w.emitted("created")).toHaveLength(1);
    w.unmount();
  });

  it("crée une relation entrante : l'item est la cible, les candidats viennent de chaque type source", async () => {
    const w = await openDialog();
    await pick("Publiée en");
    expect(api.items).toHaveBeenCalledTimes(3);
    expect(optionTexts()).toContain("← entrant (cet item est la cible)");
    expect(body().querySelector(".el-dialog .el-input-number")).toBeNull();
    await pick("One Piece");
    createButton().click();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith({
      relation_type_id: publishedAs.id,
      source_item_id: manga.id,
      target_item_id: edition.id,
      attributes: {},
    });
    w.unmount();
  });

  it("propose le rang suivant, envoyé tel quel", async () => {
    const w = await openDialog();
    await pick("Contient le tome");
    await pick("1. Astérix le Gaulois");
    createButton().click();
    await flushPromises();
    expect(api.create.mock.calls[0]![0].attributes).toEqual({ order: 3 });
    w.unmount();
  });

  it("garde un rang déjà saisi quand la proposition arrive après", async () => {
    let answer = (_: unknown) => {};
    api.relations.mockReturnValue(new Promise((r) => (answer = r)));
    const w = await openDialog();
    await pick("Contient le tome");
    const order = body().querySelector<HTMLInputElement>(
      ".el-dialog .el-input-number input",
    )!;
    order.value = "7";
    order.dispatchEvent(new Event("input"));
    order.dispatchEvent(new Event("change"));
    await flushPromises();
    answer(page(existing));
    await flushPromises();
    await pick("1. Astérix le Gaulois");
    createButton().click();
    await flushPromises();
    expect(api.create.mock.calls[0]![0].attributes).toEqual({ order: 7 });
    w.unmount();
  });

  it("laisse le rang vide si les relations ne se lisent pas", async () => {
    api.relations.mockRejectedValue(new Error("réseau"));
    const w = await openDialog();
    await pick("Contient le tome");
    await pick("1. Astérix le Gaulois");
    expect(body().querySelector(".el-message--error")).toBeNull();
    createButton().click();
    await flushPromises();
    expect(api.create.mock.calls[0]![0].attributes).toEqual({});
    w.unmount();
  });

  it("refuse une relation dont un attribut requis manque", async () => {
    const w = await openDialog();
    await pick("Crédits");
    await pick("René Goscinny");
    expect(createButton().disabled).toBe(false);
    createButton().click();
    await flushPromises();
    expect(api.create).not.toHaveBeenCalled();
    expect(w.emitted("created")).toBeUndefined();
    expect(
      body().querySelector('.el-dialog [role="alert"]')?.textContent,
    ).toBeTruthy();
    w.unmount();
  });

  it("signale un refus du serveur et garde le dialogue ouvert", async () => {
    api.create.mockRejectedValue(new Error("409"));
    const w = await openDialog();
    await pick("Publiée en");
    await pick("One Piece");
    expect(createButton().disabled).toBe(false);
    createButton().click();
    await flushPromises();
    expect(body().querySelector(".el-message--error")).not.toBeNull();
    expect(w.emitted("update:visible")).toBeUndefined();
    expect(w.emitted("created")).toBeUndefined();
    w.unmount();
  });

  // Audit C-030 : l'échec laissait une liste de types vide, sous un message éphémère.
  it("des types de relation qui ne se chargent pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.relationTypes.mockRejectedValueOnce(new Error("réseau"));
    const w = await openDialog();
    expect(body().querySelector("#relation-type-select")).toBeNull();
    await expectLoadErrorThenRetry(body(), "Type de relation");
    expect(optionTexts()).toContain("Contient le tome");
    w.unmount();
  });

  // Audit Q-040
  it("ne propose que les items du dernier type de relation choisi", async () => {
    const w = await openDialog();
    const slow = slowly(api.items);
    await pick("Contient le tome");
    await pick("Crédits");
    await slow.answer(1, page([goscinny]));
    await slow.answer(0, page([vol1]));
    expect(optionTexts().join()).toContain("Goscinny");
    expect(optionTexts().join()).not.toContain("Astérix le Gaulois");
    w.unmount();
  });

  it("signale une recherche d'items impossible", async () => {
    api.items.mockRejectedValue(new Error("réseau"));
    const w = await openDialog();
    await pick("Contient le tome");
    expect(body().querySelector(".el-message--error")?.textContent).toContain(
      "Recherche impossible",
    );
    w.unmount();
  });
});
