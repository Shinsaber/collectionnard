import { describe, expect, it } from "vitest";
import {
  collectionRelations,
  defaultSelection,
  effectiveAttributes,
  groupPlan,
  keepSelection,
  nodeLabel,
  nodeTitle,
  parentRelation,
  placementOf,
  selectedOverrides,
  workOf,
  writtenCount,
} from "./externalPlan";
import type { ExternalNode } from "@/api/types";
import { dragonBallPlan } from "../../tests/fixtures/external-plan";
import { folioPlan, POCKET } from "../../tests/fixtures/folio-plan";
import {
  COMIC,
  FREAKS,
  freaksPlan,
  FREAKS_EDITION,
  ROUGE,
  ROUGE_EDITION,
} from "../../tests/fixtures/freaks-plan";

describe("externalPlan", () => {
  it("regroupe l'œuvre et ses auteurs, puis chaque édition avec éditeurs et tomes", () => {
    const g = groupPlan(dragonBallPlan);
    expect(g.main.map((n) => n.key)).toEqual([
      "wikidata:Q15051307",
      "wikidata:Q208582",
    ]);
    expect(g.editions).toHaveLength(1);
    expect(g.editions[0]!.edition.key).toBe("bnf:cb343384394");
    expect(g.editions[0]!.publishers.map((n) => n.key)).toEqual([
      "publisher:glénat",
    ]);
    expect(g.editions[0]!.volumes).toHaveLength(3);
  });

  // Version 1.0, lot 8e.
  it("range la collection d'éditeur sous son édition, avec ses seuls liens numérotés", () => {
    const [group] = groupPlan(folioPlan).editions;
    expect(group!.collections.map((n) => n.key)).toEqual([POCKET]);
    expect(
      collectionRelations(folioPlan, group!.collections[0]!).map((r) => r.to),
    ).toEqual(["v1", "v2", "v3", "v4"]);
    expect(collectionRelations(folioPlan, group!.edition)).toEqual([]);
  });

  it("regroupe chaque saison d'une série avec ses épisodes", () => {
    const node = (
      key: string,
      role: ExternalNode["role"],
      parent?: string,
    ): ExternalNode => ({
      key,
      role,
      parent,
      item_type_id: "t",
      attributes: {},
      status: "new",
      selected: true,
      source_url: "",
    });
    const g = groupPlan({
      retrieved_at: "2026-10-17",
      nodes: [
        node("wikidata:Q1079", "work"),
        node("wikidata:Q294660", "universe", "wikidata:Q1079"),
        node("wikidata:S1", "season", "wikidata:Q1079"),
        node("wikidata:E1", "volume", "wikidata:S1"),
        node("wikidata:E2", "volume", "wikidata:S1"),
        node("bnf:box", "edition", "wikidata:Q1079"),
      ],
      relations: [],
    });
    expect(g.main.map((n) => n.key)).toEqual([
      "wikidata:Q1079",
      "wikidata:Q294660",
    ]);
    expect(g.editions.map((e) => [e.edition.key, e.volumes.length])).toEqual([
      ["wikidata:S1", 2],
      ["bnf:box", 0],
    ]);
  });

  it("sélectionne par défaut tout sauf les autres notices d'un même numéro", () => {
    const keys = defaultSelection(dragonBallPlan);
    expect(keys).toHaveLength(6);
    expect(keys).not.toContain("bnf:cb43462118n");
  });

  it("trouve la relation au parent dans les deux sens", () => {
    const person = dragonBallPlan.nodes[1]!;
    expect(parentRelation(dragonBallPlan, person)?.attributes).toEqual({
      roles: ["author", "artist"],
    });
    expect(parentRelation(dragonBallPlan, dragonBallPlan.nodes[0]!)).toBe(
      undefined,
    );
  });

  it("ne compte comme écrits que les nœuds nouveaux ou à compléter", () => {
    // Toriyama est à jour : sélectionné mais rien à écrire.
    expect(writtenCount(dragonBallPlan, defaultSelection(dragonBallPlan))).toBe(
      5,
    );
    expect(writtenCount(dragonBallPlan, [])).toBe(0);
  });

  it("applique les corrections et ne garde que celles des nœuds sélectionnés", () => {
    const toriyama = dragonBallPlan.nodes[1]!;
    const overrides = {
      [toriyama.key]: { last_name: "Toriyama", first_name: "A." },
    };
    expect(effectiveAttributes(toriyama, overrides)).toEqual({
      last_name: "Toriyama",
      first_name: "A.",
    });
    expect(effectiveAttributes(toriyama)).toBe(toriyama.attributes);
    // Toriyama est à jour, mais corrigé : il sera écrit.
    const keys = defaultSelection(dragonBallPlan);
    expect(writtenCount(dragonBallPlan, keys, overrides)).toBe(6);
    expect(selectedOverrides(overrides, keys)).toEqual(overrides);
    expect(selectedOverrides(overrides, ["wikidata:Q15051307"])).toEqual({});
  });

  // Version 1.0, lot 8d : l'œuvre de chaque édition se choisit dans l'aperçu.
  it("garde les choix faits quand l'aperçu est refait", () => {
    const before = {
      ...freaksPlan,
      nodes: freaksPlan.nodes.filter((n) => n.key !== ROUGE),
    };
    // « Rouge » arrive cochée, l'édition décochée le reste, un nœud disparu est oublié.
    expect(keepSelection(before, freaksPlan, [FREAKS, "parti"])).toEqual([
      FREAKS,
      ROUGE,
    ]);
    expect(
      keepSelection(freaksPlan, before, [FREAKS, ROUGE, ROUGE_EDITION]),
    ).toEqual([FREAKS, ROUGE_EDITION]);
  });

  it("dit l'œuvre d'une édition et le choix qui y rattache", () => {
    const by = (key: string) => freaksPlan.nodes.find((n) => n.key === key)!;
    expect(workOf(freaksPlan, by(ROUGE_EDITION))?.key).toBe(ROUGE);
    expect(workOf(freaksPlan, by(FREAKS_EDITION))?.key).toBe(FREAKS);
    expect(placementOf(by(FREAKS))).toEqual({});
    expect(placementOf(by(ROUGE))).toEqual({
      item_type_id: COMIC,
      title: "Rouge",
    });
    expect(placementOf({ ...by(ROUGE), existing_item_id: "i1" })).toEqual({
      item_id: "i1",
    });
  });

  it("lit un titre par langue, simple ou absent", () => {
    const n = (title: unknown) =>
      ({ attributes: { title } }) as unknown as ExternalNode;
    expect(nodeTitle(n({ fr: "Rouge", en: "Red" }), "en")).toBe("Red");
    expect(nodeTitle(n({ en: "Red" }), "fr")).toBe("Red");
    expect(nodeTitle(n("Rouge"), "fr")).toBe("Rouge");
    expect(nodeTitle(n(undefined), "fr")).toBe("");
    // Audit C-039 : même repli que le reste de l'aperçu, pas la première langue venue.
    expect(nodeTitle(n({ ja: "赤", en: "Red" }), "fr")).toBe("Red");
  });

  // Audit C-039 : la clé `title` était lue en dur, quel que soit le libellé du type.
  it("nomme un nœud par le libellé de son type", () => {
    const node = {
      item_type_id: "t1",
      attributes: { title: { ja: "赤", en: "Red" }, year: 2019 },
    } as unknown as ExternalNode;
    const types = [
      { id: "t1", attributes_schema: { "x-label": "{title} ({year})" } },
    ];
    expect(nodeLabel(node, types, "fr")).toBe("Red (2019)");
    expect(nodeLabel(node, [], "fr")).toBe("Red");
    expect(nodeLabel(undefined, types, "fr")).toBe("");
  });
});
