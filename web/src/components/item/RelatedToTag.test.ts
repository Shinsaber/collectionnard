import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Item } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

const api = vi.hoisted(() => ({ get: vi.fn(), relationTypes: vi.fn() }));
vi.mock("@/api/client", () => ({
  itemApi: { get: api.get },
  relationTypeApi: { list: api.relationTypes },
  extractApiError: () => ({ message: "" }),
}));

import RelatedToTag from "./RelatedToTag.vue";

const fixture = (name: string) => fixtures.find((f) => f.name === name)!;
const VOLUME_ID = "e0000000-0000-0000-0000-000000000301";
const CONTAINS_VOLUME = fixture("contains_volume");

const volume = {
  id: VOLUME_ID,
  item_type_id: fixture("Volume").id,
  item_type: {
    id: fixture("Volume").id,
    name: "Volume",
    attributes_schema: fixture("Volume").schema,
  },
  attributes: { number: 3, title: { fr: "Astérix et Cléopâtre" } },
} as unknown as Item;

function mountTag(props: { itemId: string; relationTypeId?: string }) {
  return mount(RelatedToTag, {
    props,
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

describe("RelatedToTag", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.get.mockReset().mockResolvedValue(volume);
    api.relationTypes.mockReset().mockResolvedValue({
      data: [
        {
          id: CONTAINS_VOLUME.id,
          name: CONTAINS_VOLUME.name,
          attributes_schema: CONTAINS_VOLUME.schema,
          source_item_type_ids: [],
          target_item_type_ids: [],
        },
      ],
      total: 1,
      page: 1,
      per_page: 100,
      total_pages: 1,
    });
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("nomme l'item lié par son libellé, sans charger les types de relation", async () => {
    const w = mountTag({ itemId: VOLUME_ID });
    // Avant la réponse : le début de l'identifiant.
    expect(w.text()).toBe("Liés à « e0000000 »");
    await flushPromises();
    expect(api.get).toHaveBeenCalledWith(VOLUME_ID);
    expect(w.text()).toBe("Liés à « 3. Astérix et Cléopâtre »");
    expect(api.relationTypes).not.toHaveBeenCalled();
    w.unmount();
  });

  it("précise la relation par son titre traduit", async () => {
    const w = mountTag({
      itemId: VOLUME_ID,
      relationTypeId: CONTAINS_VOLUME.id,
    });
    await flushPromises();
    expect(w.text()).toBe(
      "Liés à « 3. Astérix et Cléopâtre » via « Contient le tome »",
    );
    w.unmount();
  });

  it("suit un changement d'item", async () => {
    const w = mountTag({ itemId: VOLUME_ID });
    await flushPromises();
    api.get.mockResolvedValue({
      ...volume,
      id: "e2",
      attributes: { number: 4, title: { fr: "Le Tour de Gaule" } },
    });
    await w.setProps({ itemId: "e2" });
    await flushPromises();
    expect(api.get).toHaveBeenLastCalledWith("e2");
    expect(w.text()).toBe("Liés à « 4. Le Tour de Gaule »");
    w.unmount();
  });

  it("signale un item lié introuvable et garde l'identifiant abrégé", async () => {
    api.get.mockRejectedValue(new Error("404"));
    const w = mountTag({ itemId: VOLUME_ID });
    await flushPromises();
    expect(
      document.body.querySelector(".el-message--error")?.textContent,
    ).toContain("Item lié introuvable");
    expect(w.text()).toBe("Liés à « e0000000 »");
    w.unmount();
  });

  it("garde l'identifiant abrégé d'un type de relation inconnu", async () => {
    api.relationTypes.mockRejectedValue(new Error("réseau"));
    const w = mountTag({ itemId: VOLUME_ID, relationTypeId: "c9999999-0000" });
    await flushPromises();
    expect(w.text()).toBe(
      "Liés à « 3. Astérix et Cléopâtre » via « c9999999 »",
    );
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    w.unmount();
  });

  it("se ferme sur la croix", async () => {
    const w = mountTag({ itemId: VOLUME_ID });
    await flushPromises();
    await w.find("button[aria-label^='Ne plus filtrer par']").trigger("click");
    expect(w.emitted("close")).toHaveLength(1);
    w.unmount();
  });
});
