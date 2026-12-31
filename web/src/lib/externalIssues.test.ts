import { describe, expect, it } from "vitest";
import type { ExternalImportReport, ImportError } from "@/api/types";
import {
  CONTAINS_WORK,
  FREAKS,
  FREAKS_EDITION,
  freaksPlan,
  PUBLISHED_AS,
  ROUGE,
  ROUGE_EDITION,
} from "../../tests/fixtures/freaks-plan";
import {
  issueRoot,
  locateIssues,
  overviewRoot,
  planGraph,
  writtenRelations,
} from "./externalIssues";

const UNIVERSE_KEY = "universe:freaks squeele";
const all = freaksPlan.nodes.map((n) => n.key);
const ids = Object.fromEntries(all.map((k) => [k, `id of ${k}`]));
const report = (...errors: ImportError[]): ExternalImportReport => ({
  dry_run: true,
  applied: false,
  counts: {},
  errors,
  item_ids: ids,
});
const relationError = (
  type: string,
  from: string,
  to: string,
): ImportError => ({
  entity: "relations",
  index: 0,
  message: "refused",
  relation: {
    relation_type_id: type,
    source_item_id: ids[from]!,
    target_item_id: ids[to]!,
  },
});
const itemError = (key: string): ImportError => ({
  entity: "items",
  index: 0,
  id: ids[key]!,
  message: "refused",
});

describe("locateIssues", () => {
  it("rattache une relation refusée à celle de l'aperçu et à ses deux items", () => {
    const [issue] = locateIssues(
      freaksPlan,
      report(relationError(CONTAINS_WORK, UNIVERSE_KEY, ROUGE)),
    );
    expect(issue!.from?.key).toBe(UNIVERSE_KEY);
    expect(issue!.to?.key).toBe(ROUGE);
    expect(issue!.relation).toBe(freaksPlan.relations[3]);
  });

  it("un item nouveau refusé emporte ses relations : une seule erreur, qui les compte", () => {
    const issues = locateIssues(
      freaksPlan,
      report(
        itemError(ROUGE),
        relationError(CONTAINS_WORK, UNIVERSE_KEY, ROUGE),
        relationError(PUBLISHED_AS, ROUGE, ROUGE_EDITION),
        relationError(PUBLISHED_AS, FREAKS, FREAKS_EDITION),
      ),
    );
    expect(issues.map((i) => [i.node?.key, i.dependents])).toEqual([
      [ROUGE, 2],
      [undefined, 0],
    ]);
  });

  it("un item déjà au catalogue garde ses relations refusées, retrouvé même décoché", () => {
    const plan = {
      ...freaksPlan,
      nodes: freaksPlan.nodes.map((n) =>
        n.key === ROUGE ? { ...n, existing_item_id: ids[ROUGE]! } : n,
      ),
    };
    const { [ROUGE]: _, ...others } = ids;
    const issues = locateIssues(plan, {
      ...report(
        itemError(ROUGE),
        relationError(CONTAINS_WORK, UNIVERSE_KEY, ROUGE),
      ),
      item_ids: others,
    });
    expect(issues).toHaveLength(2);
    expect(issues[1]!.to?.key).toBe(ROUGE);
  });

  it("une erreur du fichier, ou d'un item inconnu, reste sans lieu", () => {
    const issues = locateIssues(
      freaksPlan,
      report(
        { entity: "file", index: -1, message: "bad" },
        { entity: "items", index: 0, id: "?", message: "bad" },
      ),
    );
    expect(issues.map((i) => i.node ?? i.from)).toEqual([undefined, undefined]);
    expect(issueRoot(freaksPlan, all, issues)).toBeUndefined();
  });
});

describe("planGraph", () => {
  it("n'a que les relations que l'import écrirait", () => {
    expect(writtenRelations(freaksPlan, all)).toHaveLength(4);
    expect(
      writtenRelations(
        freaksPlan,
        all.filter((k) => k !== ROUGE),
      ).map((r) => r.to),
    ).toEqual([FREAKS_EDITION, FREAKS]);
  });

  it("part de l'œuvre d'où toutes les erreurs se voient", () => {
    const errors = (...e: ImportError[]) =>
      locateIssues(freaksPlan, report(...e));
    const universe = relationError(CONTAINS_WORK, UNIVERSE_KEY, ROUGE);
    const edition = relationError(PUBLISHED_AS, ROUGE, ROUGE_EDITION);
    const other = relationError(PUBLISHED_AS, FREAKS, FREAKS_EDITION);
    expect(issueRoot(freaksPlan, all, errors(universe, edition))).toBe(ROUGE);
    // Aucune œuvre ne montre les deux : l'item de la première erreur.
    expect(issueRoot(freaksPlan, all, errors(universe, other))).toBe(
      UNIVERSE_KEY,
    );
  });

  it("range parents et enfants, corrections comprises, et marque ce qui est refusé", () => {
    const issues = locateIssues(
      freaksPlan,
      report(
        itemError(ROUGE_EDITION),
        relationError(CONTAINS_WORK, UNIVERSE_KEY, ROUGE),
      ),
    );
    const title = { title: { fr: "Rouge corrigé" } };
    const { graph, marks } = planGraph(
      freaksPlan,
      all,
      { [ROUGE]: title },
      issues,
      ROUGE,
      (id) => `type ${id.slice(-2)}`,
    );
    expect(graph.root).toMatchObject({
      id: ROUGE,
      type: "type 13",
      attributes: title,
      depth: 0,
    });
    // L'autre série de l'univers n'est ni un parent ni un enfant.
    expect(graph.nodes.map((n) => [n.id, n.depth])).toEqual([
      [ROUGE_EDITION, 1],
      [UNIVERSE_KEY, -1],
    ]);
    expect([...marks.nodes]).toEqual([ROUGE_EDITION]);
    expect([...marks.edges].map((e) => e.relation_type)).toEqual(["type 11"]);
  });
});

describe("overviewRoot", () => {
  it("part de l'item d'où tout l'import se voit : l'univers de deux œuvres", () => {
    expect(overviewRoot(freaksPlan, all)).toBe(UNIVERSE_KEY);
  });

  it("préfère l'œuvre quand elle en montre autant que son univers", () => {
    const selected = all.filter((k) => k !== ROUGE && k !== ROUGE_EDITION);
    expect(overviewRoot(freaksPlan, selected)).toBe(FREAKS);
  });

  it("n'a rien à montrer sans relation à écrire", () => {
    expect(overviewRoot(freaksPlan, [FREAKS])).toBeUndefined();
    expect(overviewRoot(freaksPlan, [])).toBeUndefined();
  });
});
