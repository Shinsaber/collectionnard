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
    relationsLink: "The relations on the item page",
    schemasFailed: "Type schemas unavailable",
  },
  nodeDialog: {
    root: "(root)",
    openItem: "Open item",
  },
};

export default en;
