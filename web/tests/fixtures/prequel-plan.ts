// Aperçu d'import externe pour les tests : un préquel, que Wikidata range au rang 0 de son cycle. La relation « Contient
// l'œuvre » compte à partir de 1 et le serveur la refuse (retour du mainteneur du 2026-12-30). Aussi servi au
// navigateur par les contrôles Playwright.
import type { ExternalPlan, ImportError } from "../../src/api/types";

const type = (prefix: string, n: number) =>
  `${prefix}0000000-0000-0000-0000-0000000000${n}`;
const CONTAINS_WORK = type("c", 11);
export const PREQUEL = "wikidata:Q2";
export const SAGA = "wikidata:Q1";
const AUTHOR = "wikidata:Q3";
const EDITION = "bnf:cb1";
const VOLUME = "bnf:cb1#volume";

const common = {
  status: "new",
  selected: true,
  source_url: "https://www.wikidata.org/wiki/Q2",
} as const;

export const prequelPlan: ExternalPlan = {
  retrieved_at: "2026-12-30",
  nodes: [
    {
      ...common,
      key: PREQUEL,
      role: "work",
      item_type_id: type("b", 18),
      attributes: { title: { fr: "Le Préquel" }, release_year: 1988 },
    },
    {
      ...common,
      key: SAGA,
      role: "universe",
      parent: PREQUEL,
      item_type_id: type("b", 11),
      attributes: { title: { fr: "Les Aventures" } },
    },
    {
      ...common,
      key: AUTHOR,
      role: "person",
      parent: PREQUEL,
      item_type_id: type("b", 16),
      attributes: { first_name: "Camille", last_name: "Durand" },
    },
    {
      ...common,
      key: EDITION,
      role: "edition",
      parent: PREQUEL,
      item_type_id: type("b", 14),
      attributes: { title: { fr: "Le Préquel" }, languages: ["fr"] },
    },
    {
      ...common,
      key: VOLUME,
      role: "volume",
      parent: EDITION,
      item_type_id: type("b", 15),
      attributes: { title: { fr: "Le Préquel" } },
    },
  ],
  relations: [
    [CONTAINS_WORK, SAGA, PREQUEL, { order: 0 }],
    [type("c", 30), PREQUEL, AUTHOR, { roles: ["author"] }],
    [type("c", 13), PREQUEL, EDITION, {}],
    [type("c", 15), EDITION, VOLUME, {}],
  ].map(([relation_type_id, from, to, attributes]) => ({
    relation_type_id: relation_type_id as string,
    from: from as string,
    to: to as string,
    attributes: attributes as Record<string, unknown>,
  })),
};

/** L'erreur du serveur, quand l'id de chaque item écrit est la clé de son nœud. */
export const prequelError: ImportError = {
  entity: "relations",
  index: 0,
  id: "0b1e6a52-0000-4000-8000-000000000000",
  message: "attributes: /order: must be >= 1 but found 0",
  relation: {
    relation_type_id: CONTAINS_WORK,
    source_item_id: SAGA,
    target_item_id: PREQUEL,
  },
};
