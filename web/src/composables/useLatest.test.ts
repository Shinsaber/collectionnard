import { describe, expect, it } from "vitest";
import { useLatest } from "./useLatest";

describe("useLatest", () => {
  it("ne laisse écrire que la dernière demande, chacune pour son bloc", () => {
    const begin = useLatest();
    const other = useLatest()();
    const first = begin();
    expect(first()).toBe(true);
    const second = begin();
    expect([first(), second(), other()]).toEqual([false, true, true]);
  });
});
