import { describe, expect, it, vi } from "vitest";
import type { PaginationParams } from "@/api/types";
import { fetchAll } from "./fetchAll";

/** Listing de `total` lignes, coupé à la page demandée. */
const listing = (total: number) =>
  vi.fn(async ({ page = 1, per_page = 20 }: PaginationParams) => ({
    data: Array.from({ length: total }, (_, i) => i + 1).slice(
      (page - 1) * per_page,
      page * per_page,
    ),
    total,
    page,
    per_page,
    total_pages: Math.ceil(total / per_page),
  }));

describe("fetchAll", () => {
  // Audit Q-058 : la 101ᵉ ligne n'était jamais demandée.
  it("lit toutes les pages, dans l'ordre", async () => {
    const list = listing(201);
    const rows = await fetchAll(list);
    expect(rows).toHaveLength(201);
    expect(rows.slice(-1)).toEqual([201]);
    expect(list.mock.calls.map(([p]) => p)).toEqual([
      { page: 1, per_page: 100 },
      { page: 2, per_page: 100 },
      { page: 3, per_page: 100 },
    ]);
  });

  it("s'arrête à la première page d'une liste courte ou vide", async () => {
    for (const total of [0, 3, 100]) {
      const list = listing(total);
      expect(await fetchAll(list)).toHaveLength(total);
      expect(list).toHaveBeenCalledTimes(1);
    }
  });

  it("s'arrête sur une page vidée entre deux demandes, et laisse passer un échec", async () => {
    const list = listing(150);
    list.mockResolvedValueOnce({
      data: [1],
      total: 150,
      page: 1,
      per_page: 100,
      total_pages: 3,
    });
    list.mockResolvedValueOnce({
      data: [],
      total: 1,
      page: 2,
      per_page: 100,
      total_pages: 3,
    });
    expect(await fetchAll(list)).toEqual([1]);
    await expect(
      fetchAll(() => Promise.reject(new Error("réseau"))),
    ).rejects.toThrow("réseau");
  });
});
