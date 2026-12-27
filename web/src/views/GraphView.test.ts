import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { useLang } from "@/composables/useLang";
import type { GraphResponse } from "@/api/types";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { setReducedMotion } from "../../tests/reducedMotion";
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

// Cytoscape dessine sur un canvas que jsdom n'a pas : un faux graphe garde les éléments reçus et
// les gestionnaires de « tap », pour simuler un clic sur un nœud ou sur le fond.
interface FakeElement {
  data(key?: string | Record<string, unknown>, value?: unknown): unknown;
}
type Tap = (evt: { target: unknown }) => void;
interface FakeCy {
  elements: { data: Record<string, unknown> }[];
  nodes: FakeElement[];
  edges: FakeElement[];
  taps: { selector?: string; handler: Tap }[];
  destroyed: boolean;
  /** Disposition demandée : le graphe se place-t-il en s'animant ? */
  animate: boolean;
  /** L'instance rendue par `cytoscape()` : cible d'un « tap » sur le fond. */
  self?: unknown;
}
const cyto = vi.hoisted(() => ({ instances: [] as FakeCy[] }));
vi.mock("cytoscape", () => {
  function element(data: Record<string, unknown>): FakeElement {
    return {
      data(key?: string | Record<string, unknown>, value?: unknown) {
        if (typeof key === "object") return Object.assign(data, key);
        if (key === undefined) return data;
        if (value !== undefined) data[key] = value;
        return data[key];
      },
    };
  }
  const factory = (opts: {
    elements: { data: Record<string, unknown> }[];
    layout: { animate: boolean };
  }) => {
    const all = opts.elements.map((e) => ({ data: { ...e.data } }));
    const state: FakeCy = {
      elements: all,
      nodes: all
        .filter((e) => !("source" in e.data))
        .map((e) => element(e.data)),
      edges: all.filter((e) => "source" in e.data).map((e) => element(e.data)),
      taps: [],
      destroyed: false,
      animate: opts.layout.animate,
    };
    cyto.instances.push(state);
    const cy = {
      on(_event: string, a: string | Tap, b?: Tap) {
        if (typeof a === "string")
          state.taps.push({ selector: a, handler: b! });
        else state.taps.push({ handler: a });
      },
      destroy: () => (state.destroyed = true),
      style: () => cy,
      batch: (fn: () => void) => fn(),
      nodes: () => state.nodes,
      edges: () => state.edges,
    };
    state.self = cy;
    return cy;
  };
  return { default: factory };
});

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

const lastCy = (): FakeCy => cyto.instances[cyto.instances.length - 1]!;
const tapNode = (id: string) => {
  const cy = lastCy();
  const nodeData = cy.elements.find((e) => e.data.id === id)!.data;
  cy.taps
    .find((t) => t.selector === "node")!
    .handler({ target: { data: (k: string) => nodeData[k] } });
};

describe("GraphView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    cyto.instances.length = 0;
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

  it("charge le graphe de l'item et nomme nœuds et arêtes d'après les schémas", async () => {
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    expect(api.graph).toHaveBeenCalledWith(ROOT, { max_depth: 3 });

    const data = lastCy().elements.map((e) => e.data);
    expect(data.find((d) => d.id === ROOT)).toMatchObject({
      title: "Dragon Ball (Glénat)",
      isRoot: true,
    });
    // Libellé recalculé par le x-label du type ({number}. {title}), titre dans la langue courante.
    expect(data.find((d) => d.id === VOLUME)).toMatchObject({
      title: "3. Le Roi",
      isRoot: false,
    });
    expect(data.find((d) => d.source === ROOT)).toMatchObject({
      target: VOLUME,
      label: "Contient le tome\n#3",
    });
    // Lot E (audit 2026-11-11) : la légende n'apparaissait qu'au rendu suivant (couleurs non réactives).
    expect(
      w.findAll('[data-test="graph-legend"] li').map((li) => li.text()),
    ).toEqual(["Édition", "Tome"]);

    expect(w.find(".el-alert").exists()).toBe(false);
    w.unmount();
  });

  // Audit U-057, repris le 2026-12-27 : le graphe se plaçait en s'animant, quel que soit le réglage du système.
  it("se place d'emblée quand le système demande de réduire les animations", async () => {
    api.graph.mockResolvedValue(graph());
    const free = await mountView();
    expect(lastCy().animate).toBe(true);
    free.w.unmount();

    const restore = setReducedMotion(true);
    const { w } = await mountView();
    restore();
    expect(lastCy().animate).toBe(false);
    w.unmount();
  });

  // Audit C-008 : le rang d'une arête est celui du x-sort de son type.
  it("numérote une arête par les clés de x-sort de son type", async () => {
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
    const edge = lastCy().elements.find((e) => e.data.source === ROOT)!;
    expect(edge.data.label).toBe("Inclut l'épisode\n#1.2");
    w.unmount();
  });

  it("ouvre le détail d'un nœud touché, puis sa fiche", async () => {
    api.graph.mockResolvedValue(graph());
    const { w, router } = await mountView();
    tapNode(VOLUME);
    await flushPromises();

    const dialog = document.body.querySelector(".el-dialog")!;
    expect(dialog.querySelector(".el-dialog__title")!.textContent).toBe(
      "3. Le Roi",
    );
    expect(dialog.querySelector(".el-tag")!.textContent!.trim()).toBe("Tome");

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
    expect(canvas.attributes("role")).toBe("img");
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

  it("referme le détail quand on touche le fond du graphe", async () => {
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    tapNode(VOLUME);
    await flushPromises();
    const dialog = w.findComponent({ name: "GraphNodeDialog" });
    expect(dialog.props("visible")).toBe(true);

    const cy = lastCy();
    const background = cy.taps.find((t) => !t.selector)!;
    // Toucher un nœud passe aussi par ce gestionnaire : seule la cible « graphe » ferme le détail.
    background.handler({ target: { data: () => undefined } });
    await nextTick();
    expect(dialog.props("visible")).toBe(true);
    background.handler({ target: cy.self });
    await nextTick();
    expect(dialog.props("visible")).toBe(false);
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
    // L'ancien graphe est détruit avant d'en dessiner un nouveau.
    expect(cyto.instances).toHaveLength(2);
    expect(cyto.instances[0]!.destroyed).toBe(true);
    // Légende : nom affiché de chaque type (x-title), dans l'ordre d'apparition.
    expect(
      w.findAll('[data-test="graph-legend"] li').map((li) => li.text()),
    ).toEqual(["Édition", "Tome"]);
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
    const cy = lastCy();
    expect(cy.nodes.map((n) => n.data("title"))).toEqual([
      "Dragon Ball (Glénat)",
      "3. The King",
    ]);
    expect(cy.edges[0]!.data("label")).toBe("Contains volume\n#3");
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
    expect(cyto.instances).toHaveLength(0);
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(api.graph).toHaveBeenCalledTimes(2);
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(cyto.instances).toHaveLength(1);
    w.unmount();
  });

  it("dessine quand même le graphe si les schémas des types manquent", async () => {
    api.itemTypes.mockRejectedValue(new Error("réseau"));
    api.graph.mockResolvedValue(graph());
    const { w } = await mountView();
    expect(document.body.querySelector(".el-message")?.textContent).toContain(
      "Schémas des types indisponibles",
    );
    const data = lastCy().elements.map((e) => e.data);
    // Sans x-label, repli sur le titre.
    expect(data.find((d) => d.id === VOLUME)!.title).toBe("Le Roi");
    expect(data.find((d) => d.id === ROOT)!.title).toBe("Dragon Ball (Glénat)");
    w.unmount();
  });
});
