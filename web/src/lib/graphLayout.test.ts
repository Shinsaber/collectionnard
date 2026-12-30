import { describe, expect, it } from "vitest";
import type { GraphEdge, GraphNode, GraphResponse } from "@/api/types";
import {
  buildGroups,
  CARD,
  GAP,
  layoutGraph,
  PANEL_LIMIT,
  spread,
  type Box,
} from "./graphLayout";

const node = (id: string, depth: number): GraphNode => ({
  id,
  type: "T",
  label: id,
  attributes: {},
  depth,
});
const edge = (from: string, to: string, type = "has"): GraphEdge => ({
  source_id: from,
  target_id: to,
  relation_type: type,
  attributes: {},
});
const graph = (nodes: GraphNode[], edges: GraphEdge[]): GraphResponse => ({
  root: node("root", 0),
  nodes,
  edges,
  truncated: false,
});
/** Un item, `n` enfants par la même relation. */
const wide = (n: number) =>
  graph(
    Array.from({ length: n }, (_, i) => node(`c${i}`, 1)),
    Array.from({ length: n }, (_, i) => edge("root", `c${i}`)),
  );
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

describe("buildGroups", () => {
  it("range les parents à gauche, les enfants à droite, un panneau par relation et par item", () => {
    const groups = buildGroups(
      graph(
        [node("p", -1), node("a", 1), node("b", 1), node("c", 1), node("d", 2)],
        [
          edge("p", "root"),
          edge("root", "a"),
          edge("root", "b"),
          edge("root", "c", "other"),
          edge("a", "d"),
        ],
      ),
    );
    expect(
      groups.map((g) => [
        g.parentId,
        g.relationType,
        g.side,
        g.members.map((m) => m.node.id),
      ]),
    ).toEqual([
      ["root", "has", -1, ["p"]],
      ["root", "has", 1, ["a", "b"]],
      ["root", "other", 1, ["c"]],
      ["a", "has", 1, ["d"]],
    ]);
  });

  it("ne range qu'une fois un item atteint par deux chemins, par la relation préférée", () => {
    const g = graph(
      [node("dvd", 1), node("season", 1), node("episode", 2)],
      [
        edge("root", "dvd"),
        edge("root", "season"),
        edge("dvd", "episode", "includes"),
        edge("season", "episode", "contains"),
      ],
    );
    const parentOf = (groups: ReturnType<typeof buildGroups>) =>
      groups.find((x) => x.members.some((m) => m.node.id === "episode"))!
        .parentId;
    expect(parentOf(buildGroups(g))).toBe("dvd");
    expect(
      parentOf(
        buildGroups(g, { preferred: (e) => e.relation_type === "contains" }),
      ),
    ).toBe("season");
  });

  it("trie fiches et panneaux, et laisse de côté un item sans relation vers la colonne d'avant", () => {
    const g = graph(
      [node("b", 1), node("a", 1), node("z", 1), node("lost", 2)],
      [
        edge("root", "b", "two"),
        edge("root", "a", "two"),
        edge("root", "z", "one"),
        edge("gone", "lost"),
      ],
    );
    const groups = buildGroups(g, {
      compare: (x, y) => x.node.id.localeCompare(y.node.id),
      compareGroups: (x, y) => x.relationType.localeCompare(y.relationType),
    });
    expect(groups.map((x) => x.members.map((m) => m.node.id))).toEqual([
      ["z"],
      ["a", "b"],
    ]);
  });
});

describe("spread", () => {
  it("laisse chaque boîte à sa place tant qu'elles ne se touchent pas", () => {
    expect(
      spread(
        [
          { center: 0, height: 10 },
          { center: 50, height: 10 },
        ],
        5,
      ),
    ).toEqual([-5, 45]);
  });

  it("écarte également deux boîtes au même endroit, et repousse le bloc entier", () => {
    const two = [
      { center: 0, height: 10 },
      { center: 0, height: 10 },
    ];
    expect(spread(two, 10)).toEqual([-15, 5]);
    // La troisième touche le bloc : les trois se recentrent, dans l'ordre.
    expect(spread([...two, { center: 0, height: 10 }], 10)).toEqual([
      -25, -5, 15,
    ]);
    expect(spread([], 10)).toEqual([]);
  });
});

describe("layoutGraph", () => {
  it("place les colonnes de part et d'autre de l'item de départ, sans chevauchement ni coordonnée négative", () => {
    const g = graph(
      [
        node("p", -1),
        node("gp", -2),
        ...["a", "b", "c"].map((id) => node(id, 1)),
        ...["a1", "b1", "c1"].map((id) => node(id, 2)),
      ],
      [
        edge("p", "root"),
        edge("gp", "p"),
        edge("root", "a", "r1"),
        edge("root", "b", "r2"),
        edge("root", "c", "r3"),
        edge("a", "a1"),
        edge("b", "b1"),
        edge("c", "c1"),
      ],
    );
    const l = layoutGraph(g, buildGroups(g));
    const x = (id: string) => l.cards.find((c) => c.node.id === id)!.x;
    expect(x("gp")).toBeLessThan(x("p"));
    expect(x("p")).toBeLessThan(l.root.x);
    expect(l.root.x).toBeLessThan(x("a"));
    expect(x("a")).toBeLessThan(x("a1"));

    const boxes: Box[] = [l.root, ...l.panels];
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)),
    );
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(GAP.edge);
      expect(b.y).toBeGreaterThanOrEqual(GAP.edge);
      expect(b.x + b.width).toBeLessThanOrEqual(l.width);
      expect(b.y + b.height).toBeLessThanOrEqual(l.height);
    }
    expect(l.links).toHaveLength(8);
    expect(l.links.some((k) => k.secondary)).toBe(false);
  });

  it("replie un long panneau, avec ce qui dépend des fiches cachées, et le déplie en plusieurs colonnes", () => {
    const g = wide(42);
    g.nodes.push(node("deep", 2));
    g.edges.push(edge("c41", "deep"));
    const groups = buildGroups(g);
    const folded = layoutGraph(g, groups);
    expect(folded.cards).toHaveLength(PANEL_LIMIT);
    expect(folded.panels).toHaveLength(1);
    expect(folded.panels[0]).toMatchObject({
      hidden: 42 - PANEL_LIMIT,
      foldable: true,
    });

    const open = layoutGraph(g, groups, new Set([groups[0]!.key]));
    expect(open.cards).toHaveLength(43);
    expect(open.panels[0]).toMatchObject({ hidden: 0, foldable: true });
  });

  it("montre tout quand une seule fiche serait cachée ; quatre colonnes au plus", () => {
    const g = wide(PANEL_LIMIT + 1);
    expect(layoutGraph(g, buildGroups(g)).panels[0]).toMatchObject({
      hidden: 0,
      foldable: false,
    });
    const widths = [4, 9, 20, 60].map((n) => {
      const w = wide(n);
      const groups = buildGroups(w);
      const l = layoutGraph(w, groups, new Set([groups[0]!.key]));
      return new Set(l.cards.map((c) => c.x)).size;
    });
    expect(widths).toEqual([1, 2, 3, 4]);
  });

  it("aligne sur une colonne les fiches d'où partent d'autres panneaux", () => {
    const g = wide(8);
    g.nodes.push(node("deep", 2));
    g.edges.push(edge("c0", "deep"));
    const l = layoutGraph(g, buildGroups(g));
    const first = l.cards.filter((c) => c.node.depth === 1);
    expect(new Set(first.map((c) => c.x)).size).toBe(1);
    expect(first[1]!.y - first[0]!.y).toBe(CARD.height + GAP.card);
  });

  it("relie en secondaire les autres relations d'un item, dans tous les sens, jamais à lui-même", () => {
    const g = graph(
      [node("a", 1), node("b", 1), node("c", 2)],
      [
        edge("root", "a", "r1"),
        edge("root", "b", "r2"),
        edge("a", "c"),
        edge("b", "c"),
        edge("c", "root"),
        edge("a", "b"),
        edge("a", "a"),
      ],
    );
    const l = layoutGraph(g, buildGroups(g));
    const secondary = l.links.filter((k) => k.secondary);
    expect(secondary.map((k) => k.ids)).toEqual([
      ["b", "c"],
      ["c", "root"],
      ["a", "b"],
    ]);
    // M x1 y1 C … x2 y2 : vers la droite, vers la gauche, puis par la droite d'une même colonne.
    const [right, left, same] = secondary.map((k) => {
      const n = k.path.match(/-?[\d.]+/g)!.map(Number);
      return [n[0]!, n[6]!];
    });
    expect(right![0]).toBeLessThan(right![1]!);
    expect(left![0]).toBeGreaterThan(left![1]!);
    expect(same![0]).toBe(same![1]);
  });

  it("dessine un item seul", () => {
    const g = graph([], []);
    const l = layoutGraph(g, buildGroups(g));
    expect(l).toMatchObject({ cards: [], panels: [], links: [] });
    expect(l.root).toMatchObject({ x: GAP.edge, y: GAP.edge });
  });
});
