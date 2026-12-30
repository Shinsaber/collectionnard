import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { useLang } from "@/composables/useLang";
import type { GraphResponse } from "@/api/types";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { expectAccessible } from "../../tests/a11y";
import GraphView from "./GraphView.vue";

const api = vi.hoisted(() => ({
  graph: vi.fn(),
  itemTypes: vi.fn(),
  relationTypes: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  itemApi: { graph: api.graph },
  itemTypeApi: { list: api.itemTypes },
  relationTypeApi: { list: api.relationTypes },
  collectionTypeApi: { list: vi.fn() },
  reviewTypeApi: { list: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

function metaType(name: string) {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name: f.name,
    attributes_schema: f.schema as Record<string, unknown>,
    source_item_type_ids: [],
    target_item_type_ids: [],
    display_order: 0,
    review_type_id: null,
    created_at: "",
    updated_at: "",
  };
}
const page = <T>(data: T[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 100,
  total_pages: 1,
});

const ROOT = "e0000000-0000-0000-0000-000000000201";
const VOLUME = "e0000000-0000-0000-0000-000000000202";

function graph(over: Partial<GraphResponse> = {}): GraphResponse {
  return {
    root: {
      id: ROOT,
      type: "Edition",
      label: "Dragon Ball (Glénat)",
      attributes: { title: "Dragon Ball (Glénat)" },
      depth: 0,
    },
    nodes: [
      {
        id: VOLUME,
        type: "Volume",
        label: "3. Le Roi",
        attributes: { number: 3, title: { fr: "Le Roi", en: "The King" } },
        depth: 1,
      },
    ],
    edges: [
      {
        source_id: ROOT,
        target_id: VOLUME,
        relation_type: "contains_volume",
        attributes: { order: 3 },
      },
    ],
    truncated: false,
    ...over,
  };
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/items/:id/graph", component: GraphView },
      { path: "/items/:id", component: { template: "<div />" } },
    ],
  });
  await router.push(`/items/${ROOT}/graph`);
  const w = mount(GraphView, {
    props: { id: ROOT },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

type View = Awaited<ReturnType<typeof mountView>>["w"];
const cards = (w: View) => w.findAll('[data-test="graph-card"]');
const openCard = async (w: View, title: string) => {
  await cards(w)
    .find((c) => c.text().includes(title))!
    .trigger("click");
  await flushPromises();
};

describe("GraphView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.itemTypes.mockResolvedValue(
      page([metaType("Edition"), metaType("Volume")]),
    );
    api.relationTypes.mockResolvedValue(page([metaType("contains_volume")]));
    await useLang().setLang("fr");
    await nextTick();
  });
  afterEach(() => {
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("charge le graphe de l'item et nomme fiches et relations d'après les schémas", async () => {
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    expect(api.graph).toHaveBeenCalledWith(ROOT, { max_depth: 3 });
    expect(cards(w).map((c) => c.text())).toEqual([
      expect.stringMatching(/Dragon Ball \(Glénat\).*Édition/),
      // Libellé recalculé par le x-label du type ({number}. {title}), titre dans la langue courante.
      expect.stringMatching(/3\. Le Roi.*#3 Tome/),
    ]);
    expect(w.get('[data-test="graph-panel"] h2').text()).toBe(
      "Contient le tome · 1",
    );
    expect(w.find(".el-alert").exists()).toBe(false);
    await expectAccessible(w, "GraphView");
    w.unmount();
  });

  // Audit C-008 : le rang d'une relation est celui du x-sort de son type.
  it("numérote une fiche par les clés de x-sort de sa relation", async () => {
    api.relationTypes.mockResolvedValue(
      page([metaType("contains_volume"), metaType("includes_episode")]),
    );
    const g = graph();
    g.edges = [
      {
        ...g.edges[0]!,
        relation_type: "includes_episode",
        attributes: { disc: 1, track: 2 },
      },
    ];
    api.graph.mockResolvedValue(g);
    const { w } = await mountView();
    expect(cards(w)[1]!.text()).toContain("#1.2");
    expect(w.get('[data-test="graph-panel"] h2').text()).toBe(
      "Inclut l'épisode · 1",
    );
    w.unmount();
  });

  it("ouvre le détail d'un nœud touché, puis sa fiche", async () => {
    api.graph.mockResolvedValue(graph());
    const { w, router } = await mountView();
    await openCard(w, "3. Le Roi");

    const dialog = document.body.querySelector(".el-dialog")!;
    expect(dialog.querySelector(".el-dialog__title")!.textContent).toBe(
      "3. Le Roi",
    );
    expect(dialog.querySelector(".el-tag")!.textContent!.trim()).toBe("Tome");
    // Les relations du nœud, en toutes lettres : au doigt, rien ne les fait ressortir dans le dessin.
    expect(
      dialog
        .querySelector('[data-test="graph-node-links"] li')!
        .textContent!.replace(/\s+/g, " ")
        .trim(),
    ).toBe(
      "Lien vers cette fiche : Contient le tome Dragon Ball (Glénat) · #3",
    );

    const open = [...dialog.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Voir la fiche",
    )!;
    open.click();
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(`/items/${VOLUME}`);
    w.unmount();
  });

  // Audit U-033 : le graphe n'avait ni rôle ni nom, et ses nœuds ne s'ouvraient qu'au toucher ou au clic.
  it("résume le graphe, et liste ses nœuds par profondeur en boutons qui ouvrent leur détail", async () => {
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    const canvas = w.get('[data-test="graph-canvas"]');
    expect(canvas.attributes("role")).toBe("group");
    expect(canvas.attributes("aria-label")).toBe("2 nœuds, 1 lien");

    const groups = w.findAll('[data-test="graph-depth"]');
    expect(groups.map((g) => g.find("h3").text())).toEqual([
      "Point de départ",
      "Profondeur 1",
    ]);
    const nodes = w.findAll('[data-test="graph-node"]');
    expect(nodes.map((n) => n.text())).toEqual([
      expect.stringContaining("Dragon Ball (Glénat)"),
      expect.stringContaining("3. Le Roi"),
    ]);
    expect(nodes[1]!.element.tagName).toBe("BUTTON");
    await nodes[1]!.trigger("click");
    await flushPromises();
    expect(
      document.body.querySelector(".el-dialog .el-dialog__title")?.textContent,
    ).toBe("3. Le Roi");
    expect(w.get('[data-test="graph-relations-link"]').attributes("href")).toBe(
      `/items/${ROOT}`,
    );
    w.unmount();
  });

  it("recharge à la profondeur choisie, bornée à 5 pour un membre", async () => {
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    const depth = w.findComponent({ name: "ElInputNumber" });
    expect(depth.props("max")).toBe(5);

    const input = w.find(".el-input-number input");
    await input.setValue("4");
    await input.trigger("change");
    await flushPromises();
    expect(api.graph).toHaveBeenLastCalledWith(ROOT, { max_depth: 4 });
    w.unmount();
  });

  it("prévient quand le serveur a tronqué le graphe", async () => {
    api.graph.mockResolvedValue(graph({ truncated: true }));
    const { w } = await mountView();
    expect(w.find(".el-alert").text()).toContain("Graphe tronqué");
    w.unmount();
  });

  it("change les libellés avec la langue sans recharger le graphe", async () => {
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    await useLang().setLang("en");
    await nextTick();
    expect(cards(w).map((c) => c.text())).toEqual([
      expect.stringContaining("Dragon Ball (Glénat)"),
      expect.stringContaining("3. The King"),
    ]);
    expect(w.get('[data-test="graph-panel"] h2').text()).toBe(
      "Contains volume · 1",
    );
    expect(api.graph).toHaveBeenCalledOnce();
    w.unmount();
  });

  // Audit U-027 : un échec laissait le cadre du graphe vide.
  it("un échec dit l'échec, sans dessiner, et « Réessayer » recharge", async () => {
    api.graph
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValue(graph());
    const { w } = await mountView();
    const alert = w.get('[data-test="load-error"]');
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toContain("Chargement impossible");
    expect(cards(w)).toHaveLength(0);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(api.graph).toHaveBeenCalledTimes(2);
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(cards(w)).toHaveLength(2);
    w.unmount();
  });

  it("dessine quand même le graphe si les schémas des types manquent", async () => {
    api.itemTypes.mockRejectedValue(new Error("réseau"));
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    expect(document.body.querySelector(".el-message")?.textContent).toContain(
      "Schémas des types indisponibles",
    );
    // Sans x-label, repli sur le titre ; sans x-title, le nom technique.
    expect(cards(w).map((c) => c.text())).toEqual([
      expect.stringMatching(/Dragon Ball \(Glénat\).*Edition/),
      expect.stringMatching(/Le Roi.*Volume/),
    ]);
    w.unmount();
  });
});
