import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import ExternalNodeTable from "./ExternalNodeTable.vue";
import ExternalNodeTags from "./ExternalNodeTags.vue";
import { freaksPlan, ROUGE } from "../../../tests/fixtures/freaks-plan";

const media = vi.hoisted(() => ({ mobile: false }));
vi.mock("@/composables/useMediaQuery", () => ({
  MOBILE_QUERY: "",
  useMediaQuery: () => ref(media.mobile),
}));

const mountTable = () =>
  mount(ExternalNodeTable, {
    props: {
      plan: freaksPlan,
      nodes: freaksPlan.nodes,
      selected: new Set([ROUGE]),
      overrides: {},
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });

describe("ExternalNodeTable", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    media.mobile = false;
    document.body.innerHTML = "";
  });

  // Lot 8d : sur téléphone, les colonnes sortaient de l'écran avec leurs boutons.
  it("range type et état sous le nom sur téléphone, en colonnes ailleurs", async () => {
    const wide = mountTable();
    await flushPromises();
    expect(wide.findAll("th")).toHaveLength(6);
    expect(wide.find('[data-test="node-details"]').exists()).toBe(false);

    media.mobile = true;
    const narrow = mountTable();
    await flushPromises();
    expect(narrow.findAll("th")).toHaveLength(4);
    expect(narrow.get('[data-test="node-details"]').text()).toContain(
      "Nouveau",
    );
  });

  it("n'offre pas de fiche source à un univers proposé", async () => {
    const w = mountTable();
    await flushPromises();
    expect(w.findAll("tbody a")).toHaveLength(freaksPlan.nodes.length - 1);
  });
});

describe("ExternalNodeTags", () => {
  it("dit l'état, la remarque et la correction", () => {
    const w = mount(ExternalNodeTags, {
      props: {
        node: { ...freaksPlan.nodes[0]!, status: "update", note: "variant" },
        corrected: true,
      },
      global: { plugins: [ElementPlus] },
    });
    expect(w.findAll(".el-tag").map((x) => x.text())).toEqual([
      "À compléter",
      "Version à part",
      "Corrigé",
    ]);
  });
});
