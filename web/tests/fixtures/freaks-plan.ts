// Aperçu d'import externe pour les tests (version 1.0, lot 8d) : « Rouge », série dérivée de Freaks' Squeele, proposée
// comme œuvre à part, et l'univers qui les réunit. Aussi servi au navigateur par les contrôles Playwright.
import type { ExternalNode, ExternalPlan } from "../../src/api/types";

export const COMIC = "b0000000-0000-0000-0000-000000000013";
export const MANGA = "b0000000-0000-0000-0000-000000000012";
export const NOVEL = "b0000000-0000-0000-0000-000000000018";
export const UNIVERSE = "b0000000-0000-0000-0000-000000000010";
const EDITION = "b0000000-0000-0000-0000-000000000014";
export const PUBLISHED_AS = "c0000000-0000-0000-0000-000000000013";
export const CONTAINS_WORK = "c0000000-0000-0000-0000-000000000011";

export const FREAKS = "wikidata:Q3086751";
export const ROUGE = `work:${COMIC}:rouge`;
export const FREAKS_EDITION = "bnf:cb41332250b";
export const ROUGE_EDITION = "bnf:cb43537633p";

const node = (
  key: string,
  role: ExternalNode["role"],
  item_type_id: string,
  title: string,
  more: Partial<ExternalNode> = {},
): ExternalNode => ({
  key,
  role,
  item_type_id,
  attributes: {
    title: { fr: title },
    ...(role === "edition" ? { languages: ["fr"] } : {}),
  },
  status: "new",
  selected: true,
  source_url: role === "universe" ? "" : "https://catalogue.bnf.fr/",
  ...more,
});

export const freaksPlan: ExternalPlan = {
  retrieved_at: "2026-12-25",
  nodes: [
    node(FREAKS, "work", COMIC, "Freaks' Squeele"),
    node(FREAKS_EDITION, "edition", EDITION, "Freaks' squeele", {
      parent: FREAKS,
    }),
    node(ROUGE, "work", COMIC, "Rouge"),
    node(ROUGE_EDITION, "edition", EDITION, "Rouge", { parent: ROUGE }),
    node("universe:freaks squeele", "universe", UNIVERSE, "Freaks' Squeele", {
      parent: FREAKS,
    }),
  ],
  relations: [
    [PUBLISHED_AS, FREAKS, FREAKS_EDITION],
    [PUBLISHED_AS, ROUGE, ROUGE_EDITION],
    [CONTAINS_WORK, "universe:freaks squeele", FREAKS],
    [CONTAINS_WORK, "universe:freaks squeele", ROUGE],
  ].map(([relation_type_id, from, to]) => ({
    relation_type_id: relation_type_id!,
    from: from!,
    to: to!,
    attributes: {},
  })),
  placement: {
    work_type_ids: [COMIC, MANGA, NOVEL],
    universe_type_id: UNIVERSE,
  },
};
