import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { RelatedCollection } from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";

const api = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/api/client", () => ({
  collectionTypeApi: api,
  extractApiError: () => ({ message: "" }),
}));

import RelationCollectionsBadge from "./RelationCollectionsBadge.vue";

const ownership = fixtures.find((f) => f.name === "Ownership")!;

function lot(over: Partial<RelatedCollection> = {}): RelatedCollection {
  return {
    id: "c1",
    name: "Ma bédéthèque",
    collection_type_id: ownership.id,
    lot_id: "l1",
    quantity: 1,
    attributes: {},
    ...over,
  };
}

function mountBadge(collections: RelatedCollection[]) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  return mount(RelationCollectionsBadge, {
    props: { collections },
    // Transition réelle : le popover charge les types sur son `before-enter`.
    global: { plugins: [ElementPlus, router], stubs: { transition: false } },
    attachTo: document.body,
  });
}

const popover = () => document.body.querySelector(".el-popover");

/** Le popover s'ouvre après un délai nul (`show-after`) : on attend le chargement des types. */
async function openPopover(w: ReturnType<typeof mountBadge>) {
  await w.find("button").trigger("click");
  await vi.waitFor(() => expect(api.list).toHaveBeenCalled());
  await flushPromises();
}

describe("RelationCollectionsBadge", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.list.mockReset().mockResolvedValue({
      data: [
        {
          id: ownership.id,
          name: ownership.name,
          attributes_schema: ownership.schema,
          item_type_ids: [],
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

  it("nomme la seule collection, ou compte les collections distinctes", () => {
    const one = mountBadge([lot(), lot({ lot_id: "l2", quantity: 2 })]);
    expect(one.find("button").text()).toBe("Ma bédéthèque");
    expect(one.find("button").attributes("aria-label")).toBe(
      "Dans vos collections : Ma bédéthèque",
    );
    one.unmount();

    const two = mountBadge([
      lot(),
      lot({ id: "c2", name: "Prêtés", lot_id: "l3" }),
    ]);
    expect(two.find("button").text()).toBe("Dans 2 collections");
    expect(two.find("button").attributes("aria-label")).toBe(
      "Dans vos collections : Ma bédéthèque, Prêtés",
    );
    two.unmount();
  });

  it("au clic, charge les types et détaille chaque lot avec ses attributs", async () => {
    const w = mountBadge([
      lot({ attributes: { condition: "very_good" } }),
      lot({ lot_id: "l2", quantity: 2, attributes: {} }),
    ]);
    expect(api.list).not.toHaveBeenCalled();
    await openPopover(w);
    expect(api.list).toHaveBeenCalledTimes(1);
    const items = [...popover()!.querySelectorAll("li")];
    expect(items).toHaveLength(2);
    expect(items[0]!.querySelector("a")!.getAttribute("href")).toBe(
      "/collections/c1",
    );
    expect(items[0]!.querySelector("dt")!.textContent).toBe("État physique");
    expect(items[0]!.querySelector("dd")!.textContent?.trim()).toBe("Très bon");
    expect(items[1]!.textContent).toContain("2 exemplaires");
    expect(items[1]!.querySelector("dl")).toBeNull();
    w.unmount();
  });

  it("signale l'échec du chargement des types et garde les noms", async () => {
    api.list.mockRejectedValue(new Error("réseau"));
    const w = mountBadge([lot({ attributes: { condition: "very_good" } })]);
    await openPopover(w);
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    const item = popover()!.querySelector("li")!;
    expect(item.textContent).toContain("Ma bédéthèque");
    // Sans schéma, la clé brute reste lisible.
    expect(item.querySelector("dt")!.textContent).not.toBe("État physique");
    w.unmount();
  });
});
