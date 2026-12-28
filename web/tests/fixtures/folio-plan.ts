import type { ExternalNode, ExternalPlan } from "@/api/types";

// Aperçu d'un roman en quatre tomes numérotés dans la collection de leur éditeur (version 1.0, lot 8e).
export const POCKET = "bnf:cb34228117m";
const EDITION = "bnf:cb45767941c";
const PUBLISHER = "publisher:pocket";
const CONTAINS = "c0000000-0000-0000-0000-000000000018";
const PUBLISHED_BY = "c0000000-0000-0000-0000-000000000031";

const node = (
  key: string,
  role: ExternalNode["role"],
  type: string,
  attributes: Record<string, unknown>,
): ExternalNode => ({
  key,
  role,
  item_type_id: `b0000000-0000-0000-0000-0000000000${type}`,
  attributes,
  status: "new",
  selected: true,
  parent: role === "edition" ? undefined : EDITION,
  source_url: "https://catalogue.bnf.fr/",
});

export const folioPlan: ExternalPlan = {
  retrieved_at: "2026-12-25",
  nodes: [
    node(EDITION, "edition", "14", { title: { fr: "Les misérables" } }),
    node(PUBLISHER, "publisher", "17", { name: "Pocket" }),
    node(POCKET, "collection", "19", { name: "Presses pocket" }),
    ...[1, 2, 3, 4].map((n) => node(`v${n}`, "volume", "15", { number: n })),
  ],
  relations: [
    ...[1, 2, 3, 4].map((n) => ({
      relation_type_id: CONTAINS,
      from: POCKET,
      to: `v${n}`,
      attributes: { order: 6096 + n },
    })),
    {
      relation_type_id: PUBLISHED_BY,
      from: POCKET,
      to: PUBLISHER,
      attributes: { roles: ["publisher"] },
    },
  ],
};
