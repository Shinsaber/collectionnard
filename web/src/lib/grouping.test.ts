import { describe, expect, it } from "vitest";
import type { ItemType, RelationType } from "@/api/types";
import { parentTypes } from "./grouping";

const type = (id: string) => ({ id }) as ItemType;
const relation = (from: string[], to: string[], composition = true) =>
  ({
    source_item_type_ids: from,
    target_item_type_ids: to,
    attributes_schema: composition ? { "x-completeness": true } : {},
  }) as unknown as RelationType;

describe("parentTypes", () => {
  const types = ["saga", "manga", "edition", "volume"].map(type);
  const relations = [
    relation(["edition"], ["volume"]),
    relation(["saga"], ["manga"]),
    relation(["manga"], ["volume"], false),
  ];

  it("les sources des relations de composition vers un type accepté", () => {
    const ids = (accepted: string[]) =>
      parentTypes(relations, types, accepted).map((t) => t.id);
    expect(ids(["volume"])).toEqual(["edition"]);
    expect(ids([])).toEqual(["saga", "edition"]);
    expect(ids(["edition"])).toEqual([]);
  });
});
