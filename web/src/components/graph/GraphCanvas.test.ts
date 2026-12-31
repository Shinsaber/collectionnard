import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { useMetaTypes } from "@/stores/metaTypes";
import type { GraphResponse, ItemType, RelationType } from "@/api/types";
import { expectAccessible } from "../../../tests/a11y";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import GraphCanvas from "./GraphCanvas.vue";

const metaType = (name: string) => {
  const f = fixtures.find((x) => x.name === name)!;
  return { id: f.id, name: f.name, attributes_schema: f.schema };
};
const volume = (n: number) => ({
  id: `v${n}`,
  type: "Volume",
  label: `Tome ${n}`,
  attributes: {
    number: n,
    title: { fr: `Titre ${n}` },
    ...(n === 1 && { images: { front: ["/api/v1/uploads/tome1.jpg"] } }),
  },
  depth: 1,
});
/** Une édition et ses tomes, rendus par le serveur du dernier au premier. */
function edition(volumes: number): GraphResponse {
  const numbers = Array.from({ length: volumes }, (_, i) => volumes - i);
  return {
    root: {
      id: "root",
      type: "Edition",
      label: "",
      attributes: { title: "Dragon Ball (Glénat)" },
      depth: 0,
    },
    nodes: numbers.map(volume),
    edges: numbers.map((n) => ({
      source_id: "root",
      target_id: `v${n}`,
      relation_type: "contains_volume",
      attributes: { order: n },
    })),
    truncated: false,
  };
}
async function mountCanvas(graph: GraphResponse) {
  const w = mount(GraphCanvas, {
    props: { graph, summary: "Résumé" },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const card = (w: Awaited<ReturnType<typeof mountCanvas>>, text: string) =>
  w.findAll('[data-test="graph-card"]').find((c) => c.text().includes(text))!;

describe("GraphCanvas", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const types = useMetaTypes();
    types.itemTypes = ["Edition", "Volume"].map(
      metaType,
    ) as unknown as ItemType[];
    types.relationTypes = [
      metaType("contains_volume"),
    ] as unknown as RelationType[];
  });

  it("montre chaque item avec sa couverture, son type et son rang, sous le nom de la relation", async () => {
    const w = await mountCanvas(edition(2));
    const canvas = w.get('[data-test="graph-canvas"]');
    expect(canvas.attributes("role")).toBe("group");
    expect(canvas.attributes("aria-label")).toBe("Résumé");
    expect(w.get('[data-test="graph-panel"] h2').text()).toBe(
      "Contient le tome · 2",
    );
    const cards = w.findAll('[data-test="graph-card"]');
    // Dans l'ordre du rang, quel que soit celui du serveur.
    expect(cards.map((c) => c.text())).toEqual([
      expect.stringMatching(/Dragon Ball \(Glénat\).*Édition/),
      expect.stringMatching(/1\. Titre 1.*#1 Tome/),
      expect.stringMatching(/2\. Titre 2.*#2 Tome/),
    ]);
    // La vignette, pas l'original (audit Q-042) ; sans image, les initiales.
    expect(cards[1]!.get("img").attributes("src")).toBe(
      "/api/v1/uploads/tome1.jpg?w=240",
    );
    expect(cards[2]!.find("img").exists()).toBe(false);
    expect(w.findAll('[data-test="graph-link"]')).toHaveLength(1);
    expect(w.find('[data-test="graph-secondary"]').exists()).toBe(false);

    await cards[2]!.trigger("click");
    expect(w.emitted("open")).toEqual([
      [expect.objectContaining({ id: "v2" })],
    ]);
    await expectAccessible(w, "GraphCanvas");
    w.unmount();
  });

  it("replie un long panneau et le déplie", async () => {
    const w = await mountCanvas(edition(12));
    const more = w.get('[data-test="graph-more"]');
    expect(w.findAll('[data-test="graph-card"]')).toHaveLength(9);
    expect(more.text()).toBe("Afficher les 4 autres");
    expect(more.attributes("aria-expanded")).toBe("false");
    expect(more.attributes("aria-label")).toBe(
      "Afficher les 4 autres : Contient le tome",
    );
    await more.trigger("click");
    expect(w.findAll('[data-test="graph-card"]')).toHaveLength(13);
    expect(more.text()).toBe("Replier");
    expect(more.attributes("aria-expanded")).toBe("true");
    await more.trigger("click");
    expect(w.findAll('[data-test="graph-card"]')).toHaveLength(9);
    w.unmount();
  });

  it("fait ressortir les relations de l'item survolé à la souris, pas touché du doigt", async () => {
    const graph = edition(3);
    graph.edges.push({
      source_id: "v1",
      target_id: "v2",
      relation_type: "unknown_relation",
      attributes: {},
    });
    const w = await mountCanvas(graph);
    expect(w.get('[data-test="graph-secondary"]').text()).toContain(
      "Autre relation",
    );
    const faded = () =>
      w
        .findAll('[data-test="graph-card"]')
        .filter((c) => c.classes("opacity-35"))
        .map((c) => c.text());
    const enter = async (pointerType: string) => {
      card(w, "Titre 1").element.dispatchEvent(
        new PointerEvent("pointerenter", { pointerType }),
      );
      await flushPromises();
    };
    await enter("touch");
    expect(faded()).toEqual([]);
    await enter("mouse");
    expect(faded()).toEqual([expect.stringContaining("Titre 3")]);
    expect(
      w
        .findAll('[data-test="graph-link"]')
        .map((l) => l.classes("stroke-primary")),
    ).toEqual([true, true]);
    await card(w, "Titre 1").trigger("pointerleave");
    expect(faded()).toEqual([]);
    w.unmount();
  });

  it("signale ce qui est refusé, en tête d'un panneau replié : rien n'y reste caché", async () => {
    const graph = edition(12);
    const refused = graph.edges.find((e) => e.target_id === "v11")!;
    const w = await mountCanvas(graph);
    expect(w.find('[data-test="graph-problem"]').exists()).toBe(false);
    await w.setProps({
      marks: { nodes: new Set(["v12"]), edges: new Set([refused]) },
    });
    const cards = w.findAll('[data-test="graph-card"]').map((c) => c.text());
    expect(cards.slice(1, 4)).toEqual([
      expect.stringMatching(/Titre 11.*Relation refusée/),
      expect.stringMatching(/Titre 12.*Refusé/),
      expect.stringContaining("Titre 1"),
    ]);
    const link = w.get('[data-test="graph-link"]');
    expect(link.classes()).toContain("stroke-danger");
    await expectAccessible(w, "GraphCanvas, refus");
    w.unmount();
  });

  it("agrandit, réduit et recadre par ses boutons nommés", async () => {
    const w = await mountCanvas(edition(1));
    const width = () =>
      parseFloat(
        (w.get('[data-test="graph-canvas"] > div').element as HTMLElement).style
          .width,
      );
    const press = async (name: string) => {
      await w.get(`button[aria-label="${name}"]`).trigger("click");
      await flushPromises();
    };
    const start = width();
    await press("Agrandir");
    expect(width()).toBeCloseTo(start * 1.25);
    await press("Réduire");
    expect(width()).toBeCloseTo(start);
    await press("Agrandir");
    await press("Tout voir");
    expect(width()).toBeCloseTo(start);
    await press("Agrandir");
    await press("Revenir au point de départ");
    expect(width()).toBeCloseTo(start);
    w.unmount();
  });
});
