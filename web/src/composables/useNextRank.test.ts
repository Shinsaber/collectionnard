import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemRelation, RelationType } from "@/api/types";
import fixtures from "../../tests/fixtures/seed-schemas.json";

const relations = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({ itemApi: { relations } }));

import { nextRankFrom } from "./useNextRank";

const type = (name: string) => {
  const f = fixtures.find((x) => x.name === name)!;
  return {
    id: f.id,
    name,
    attributes_schema: f.schema,
  } as unknown as RelationType;
};
const rel = (attributes: Record<string, unknown>, source = "e1") =>
  ({ source_item_id: source, attributes }) as unknown as ItemRelation;
const page = (data: ItemRelation[], total_pages = 1) => ({ data, total_pages });

describe("nextRankFrom", () => {
  beforeEach(() => {
    relations.mockReset();
  });

  it("suit le plus grand rang de la source, sans compter les relations entrantes ni celles sans rang", async () => {
    relations.mockResolvedValue(
      page([
        rel({ order: 2 }),
        rel({ order: 10 }),
        rel({}),
        rel({ order: 40 }, "x"),
      ]),
    );
    const rt = type("contains_volume");
    expect(await nextRankFrom("e1", rt)).toEqual({ order: 11 });
    expect(relations).toHaveBeenCalledWith("e1", {
      relation_type_id: rt.id,
      page: 1,
      per_page: 100,
    });
  });

  it("lit les pages depuis la fin jusqu'à un rang", async () => {
    const pages = [
      page([rel({ order: 1 })], 3),
      page([rel({ order: 142 })], 3),
      page([rel({})], 3),
    ];
    relations.mockImplementation((_id, p: { page: number }) =>
      Promise.resolve(pages[p.page - 1]),
    );
    expect(await nextRankFrom("e1", type("contains_volume"))).toEqual({
      order: 143,
    });
    expect(relations.mock.calls.map((c) => c[1].page)).toEqual([1, 3, 2]);
  });

  it("ne demande rien pour un type sans x-sort, ne propose rien à une source vide", async () => {
    expect(await nextRankFrom("e1", type("published_as"))).toEqual({});
    expect(relations).not.toHaveBeenCalled();
    relations.mockResolvedValue(page([]));
    expect(await nextRankFrom("e1", type("contains_volume"))).toEqual({});
  });
});
