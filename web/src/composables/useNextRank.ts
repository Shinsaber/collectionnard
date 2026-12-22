// Rang proposé à une nouvelle relation : le suivant du dernier rang de la source (`x-sort` du type). Le tri se
// lit toujours sur le lien : sans proposition, un tome ajouté à la main n'aurait pas de rang et passerait en dernier.
import { itemApi } from "@/api/client";
import type { ItemRelation, RelationType } from "@/api/types";
import { compareRank, nextRank, sortKeys, sortRank } from "@/lib/schema";

const PER_PAGE = 100;

/** Attributs de rang à proposer pour une relation de type `rt` partant de `sourceId`, {} sans rang à suivre. */
export async function nextRankFrom(
  sourceId: string,
  rt: RelationType,
): Promise<Record<string, number>> {
  const schema = rt.attributes_schema;
  if (!sortKeys(schema).length) return {};
  const load = (page: number) =>
    itemApi.relations(sourceId, {
      relation_type_id: rt.id,
      page,
      per_page: PER_PAGE,
    });
  const last = (rels: ItemRelation[]): ItemRelation | undefined =>
    rels
      .filter(
        (r) => r.source_item_id === sourceId && sortRank(schema, r.attributes),
      )
      .sort((a, b) => compareRank(schema, b.attributes, a.attributes))[0];
  const first = await load(1);
  // Le serveur range par rang croissant, sans rang en dernier : le plus grand est vers la fin.
  for (let page = first.total_pages; page > 1; page--) {
    const found = last((await load(page)).data);
    if (found) return nextRank(schema, found.attributes);
  }
  return nextRank(schema, last(first.data)?.attributes);
}
