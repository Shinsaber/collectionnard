import type fr from "../fr/graph";

const en: typeof fr = {
  view: {
    title: "Relationship graph",
    depth: "Depth:",
    truncated:
      "Truncated graph: the server node limit has been reached. Reduce the depth to see every relationship.",
    backToItem: "Back to the item",
    summary: "{nodes}, {edges}",
    nodeCount: "no node | {n} node | {n} nodes",
    edgeCount: "no link | {n} link | {n} links",
    nodes: "List of nodes ({n})",
    root: "Starting point",
    atDepth: "Depth {n}",
    secondary: "Other relation of an item already shown",
    refusedItem: "Refused",
    refusedRelation: "Relation refused",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Show everything",
    recenter: "Back to the starting point",
    showMore: "Show {n} more | Show {n} more",
    showLess: "Show fewer",
    relationsLink: "The relations on the item page",
    schemasFailed: "Type schemas unavailable",
  },
  nodeDialog: {
    root: "(root)",
    relations: "Relations in this graph",
    openItem: "Open item",
  },
};

export default en;
