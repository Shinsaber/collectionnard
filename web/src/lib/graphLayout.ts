// Mise en page du graphe des relations (components/graph/GraphCanvas.vue) : fonctions pures, sans Vue ni DOM.
//
// Une colonne par profondeur : l'item de départ au milieu, ce qui le contient à gauche (profondeurs négatives), ce
// qu'il contient à droite. Dans une colonne, les items qu'une même relation rattache au même item partagent un
// panneau, dont le titre dit la relation une seule fois. Un item atteint par plusieurs chemins n'a qu'une fiche : ses
// autres relations sont des liens secondaires.
import type { GraphEdge, GraphNode, GraphResponse } from "@/api/types";

export const CARD = { width: 236, height: 84 } as const;
export const ROOT = { width: 208, height: 232 } as const;
export const PANEL = { padding: 10, header: 34, more: 56 } as const;
/** Entre deux colonnes (les liens y passent), deux panneaux, deux fiches ; autour du tout. */
export const GAP = { column: 88, panel: 20, card: 8, edge: 28 } as const;
/** Fiches montrées d'un panneau replié. */
export const PANEL_LIMIT = 8;

export interface GraphMember {
  node: GraphNode;
  /** Relation qui range l'item dans son panneau. */
  edge: GraphEdge;
}

export interface GraphGroup {
  key: string;
  parentId: string;
  relationType: string;
  /** 1 : l'item de rattachement est la source (à droite) ; -1 : il est la cible (à gauche). */
  side: 1 | -1;
  depth: number;
  members: GraphMember[];
}

export interface GroupOptions {
  /** Relation préférée quand plusieurs rattachent un item à la colonne d'avant (composition d'abord). */
  preferred?: (edge: GraphEdge) => boolean;
  /** Ordre des fiches d'un panneau. */
  compare?: (a: GraphMember, b: GraphMember) => number;
  /** Ordre des panneaux d'un même item : le serveur rend les relations dans un ordre qui varie. */
  compareGroups?: (a: GraphGroup, b: GraphGroup) => number;
}

/** Range chaque item, sauf celui de départ, dans un panneau. */
export function buildGroups(
  graph: GraphResponse,
  { preferred = () => false, compare, compareGroups }: GroupOptions = {},
): GraphGroup[] {
  const depths = new Map(
    [graph.root, ...graph.nodes].map((n) => [n.id, n.depth]),
  );
  const candidates = new Map<string, GraphEdge[]>();
  const add = (id: string, edge: GraphEdge) => {
    const list = candidates.get(id);
    if (list) list.push(edge);
    else candidates.set(id, [edge]);
  };
  for (const e of graph.edges) {
    const from = depths.get(e.source_id);
    const to = depths.get(e.target_id);
    if (from === undefined || to === undefined) continue;
    if (to > 0 && from === to - 1) add(e.target_id, e);
    if (from < 0 && to === from + 1) add(e.source_id, e);
  }

  const groups = new Map<string, GraphGroup>();
  for (const node of graph.nodes) {
    const edges = candidates.get(node.id);
    // Sans relation vers la colonne d'avant (supprimée pendant la lecture) : rien où le ranger, la liste le garde.
    if (!edges) continue;
    const edge = edges.find(preferred) ?? edges[0]!;
    const side = node.depth > 0 ? 1 : -1;
    const parentId = side === 1 ? edge.source_id : edge.target_id;
    const key = `${parentId}|${edge.relation_type}|${side}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        parentId,
        relationType: edge.relation_type,
        side,
        depth: node.depth,
        members: [],
      };
      groups.set(key, group);
    }
    group.members.push({ node, edge });
  }
  const out = [...groups.values()];
  if (compare) for (const g of out) g.members.sort(compare);
  if (compareGroups) out.sort(compareGroups);
  return out;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PlacedCard extends Box {
  node: GraphNode;
  /** Absente pour l'item de départ. */
  edge?: GraphEdge;
}
export interface PlacedPanel extends Box {
  group: GraphGroup;
  /** Fiches non montrées. */
  hidden: number;
  /** Le panneau peut se replier ou se déplier. */
  foldable: boolean;
}
export interface PlacedLink {
  key: string;
  path: string;
  secondary: boolean;
  /** Items que le lien relie : il s'accentue avec l'un d'eux. */
  ids: string[];
  /** Relations qu'il dessine : une par fiche montrée du panneau. */
  edges: GraphEdge[];
}
export interface GraphLayout {
  width: number;
  height: number;
  root: PlacedCard;
  cards: PlacedCard[];
  panels: PlacedPanel[];
  links: PlacedLink[];
  /** Décalage des tracés, dont le repère est centré sur l'item de départ. */
  offset: { x: number; y: number };
}

/**
 * Haut de chaque boîte d'une colonne, dans l'ordre donné, au plus près de son centre souhaité et sans
 * chevauchement : des boîtes qui se touchent forment un bloc, placé à la moyenne de leurs souhaits.
 */
export function spread(
  boxes: { center: number; height: number }[],
  gap: number,
): number[] {
  const blocks: { sum: number; count: number; height: number }[] = [];
  const top = (b: { sum: number; count: number }) => b.sum / b.count;
  for (const box of boxes) {
    let block = {
      sum: box.center - box.height / 2,
      count: 1,
      height: box.height,
    };
    for (
      let last = blocks[blocks.length - 1];
      last && top(last) + last.height + gap > top(block);
      last = blocks[blocks.length - 1]
    ) {
      blocks.pop();
      // Souhaits du bloc d'après, ramenés au haut du bloc fusionné.
      const shift = last.height + gap;
      block = {
        sum: last.sum + block.sum - shift * block.count,
        count: last.count + block.count,
        height: shift + block.height,
      };
    }
    blocks.push(block);
  }
  const tops: number[] = [];
  let i = 0;
  for (const block of blocks) {
    let y = top(block);
    for (let n = 0; n < block.count; n++) {
      tops.push(y);
      y += boxes[i++]!.height + gap;
    }
  }
  return tops;
}

/** Courbe horizontale d'un point à l'autre ; `from` et `to` : côté (1 droite, -1 gauche) par où elle sort et entre. */
function curve(
  [x1, y1]: [number, number],
  [x2, y2]: [number, number],
  from: 1 | -1,
  to: 1 | -1,
): string {
  const reach = Math.max(GAP.column / 2, Math.abs(x2 - x1) / 2);
  return `M${x1} ${y1}C${x1 + from * reach} ${y1} ${x2 + to * reach} ${y2} ${x2} ${y2}`;
}

const middle = (b: Box) => b.y + b.height / 2;
const sideOf = (b: Box, side: 1 | -1) => (side === 1 ? b.x + b.width : b.x);

/** Lien entre deux fiches : par les côtés qui se font face, ou par la droite dans une même colonne. */
function cardLink(source: Box, target: Box): string {
  const [from, to]: [1 | -1, 1 | -1] =
    target.x >= source.x + source.width
      ? [1, -1]
      : target.x + target.width <= source.x
        ? [-1, 1]
        : [1, 1];
  return curve(
    [sideOf(source, from), middle(source)],
    [sideOf(target, to), middle(target)],
    from,
    to,
  );
}

const columnsFor = (count: number) =>
  count <= 4 ? 1 : count <= 12 ? 2 : count <= 30 ? 3 : 4;

/** Place panneaux, fiches et liens ; `expanded` : clés des panneaux dépliés. */
export function layoutGraph(
  graph: GraphResponse,
  groups: GraphGroup[],
  expanded: ReadonlySet<string> = new Set(),
): GraphLayout {
  const root: PlacedCard = {
    node: graph.root,
    x: -ROOT.width / 2,
    y: -ROOT.height / 2,
    ...ROOT,
  };
  const cards = new Map<string, PlacedCard>([[graph.root.id, root]]);
  const panels: PlacedPanel[] = [];
  const links: PlacedLink[] = [];
  const parents = new Set(groups.map((g) => g.parentId));
  const primary = new Set<GraphEdge>();

  for (const side of [1, -1] as const) {
    let edge = ROOT.width / 2 + GAP.column;
    for (let depth = 1; ; depth++) {
      // Un item replié emporte ce qui en dépend : la colonne ne garde que les panneaux d'une fiche montrée.
      const column = groups
        .filter((g) => g.depth === side * depth && cards.has(g.parentId))
        .map((group, order) => ({
          group,
          order,
          parent: cards.get(group.parentId)!,
        }))
        .sort(
          (a, b) => middle(a.parent) - middle(b.parent) || a.order - b.order,
        )
        .map(({ group, parent }) => {
          const total = group.members.length;
          // Une seule fiche cachée prendrait moins de place que son bouton.
          const foldable = total > PANEL_LIMIT + 1;
          const shown =
            foldable && !expanded.has(group.key)
              ? group.members.slice(0, PANEL_LIMIT)
              : group.members;
          // Des liens partent de ces fiches : côte à côte, ils passeraient sous leurs voisines.
          const columns = shown.some((m) => parents.has(m.node.id))
            ? 1
            : columnsFor(shown.length);
          const rows = Math.ceil(shown.length / columns);
          return {
            group,
            parent,
            shown,
            columns,
            foldable,
            width:
              2 * PANEL.padding + columns * (CARD.width + GAP.card) - GAP.card,
            height:
              PANEL.header +
              rows * (CARD.height + GAP.card) -
              GAP.card +
              PANEL.padding +
              (foldable ? PANEL.more : 0),
          };
        });
      if (column.length === 0) break;

      const tops = spread(
        column.map((c) => ({ center: middle(c.parent), height: c.height })),
        GAP.panel,
      );
      column.forEach((c, i) => {
        const panel: PlacedPanel = {
          group: c.group,
          x: side === 1 ? edge : -edge - c.width,
          y: tops[i]!,
          width: c.width,
          height: c.height,
          hidden: c.group.members.length - c.shown.length,
          foldable: c.foldable,
        };
        panels.push(panel);
        c.shown.forEach(({ node, edge: relation }, n) => {
          primary.add(relation);
          cards.set(node.id, {
            node,
            edge: relation,
            x:
              panel.x +
              PANEL.padding +
              (n % c.columns) * (CARD.width + GAP.card),
            y:
              panel.y +
              PANEL.header +
              Math.floor(n / c.columns) * (CARD.height + GAP.card),
            ...CARD,
          });
        });
        // Droit quand le panneau est en face de sa fiche.
        const y = Math.min(
          Math.max(middle(c.parent), panel.y + PANEL.header / 2),
          panel.y + panel.height - PANEL.header / 2,
        );
        const near: [number, number] = [
          sideOf(c.parent, side),
          middle(c.parent),
        ];
        const far: [number, number] = [
          side === 1 ? panel.x : panel.x + panel.width,
          y,
        ];
        links.push({
          key: c.group.key,
          // De la source à la cible : la flèche est à la fin.
          path: side === 1 ? curve(near, far, 1, -1) : curve(far, near, 1, -1),
          secondary: false,
          ids: [c.group.parentId, ...c.shown.map((m) => m.node.id)],
          edges: c.shown.map((m) => m.edge),
        });
      });
      edge += Math.max(...column.map((c) => c.width)) + GAP.column;
    }
  }

  graph.edges.forEach((e, i) => {
    const source = cards.get(e.source_id);
    const target = cards.get(e.target_id);
    if (primary.has(e) || !source || !target || source === target) return;
    links.push({
      key: `secondary-${i}`,
      path: cardLink(source, target),
      secondary: true,
      ids: [e.source_id, e.target_id],
      edges: [e],
    });
  });

  return shiftToOrigin(root, [...cards.values()].slice(1), panels, links);
}

/** Ramène les boîtes à l'origine, marge comprise ; les tracés se décalent au rendu, de `offset`. */
function shiftToOrigin(
  root: PlacedCard,
  cards: PlacedCard[],
  panels: PlacedPanel[],
  links: PlacedLink[],
): GraphLayout {
  const boxes: Box[] = [root, ...panels];
  const left = Math.min(...boxes.map((b) => b.x)) - GAP.edge;
  const top = Math.min(...boxes.map((b) => b.y)) - GAP.edge;
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + GAP.edge;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + GAP.edge;
  const move = <T extends Box>(b: T): T => ({
    ...b,
    x: b.x - left,
    y: b.y - top,
  });
  return {
    width: right - left,
    height: bottom - top,
    root: move(root),
    cards: cards.map(move),
    panels: panels.map(move),
    links,
    offset: { x: -left, y: -top },
  };
}
