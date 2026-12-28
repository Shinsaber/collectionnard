import { slowly } from "../../tests/slowApi";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { usePagination } from "./usePagination";
import type { PaginatedResponse } from "@/api/types";

function response<T>(data: T[], total: number): PaginatedResponse<T> {
  return {
    data,
    total,
    page: 1,
    per_page: 20,
    total_pages: Math.ceil(total / 20),
  };
}

describe("usePagination", () => {
  it("charge les données avec page / per_page et les paramètres supplémentaires", async () => {
    const fetchFn = vi.fn().mockResolvedValue(response(["a", "b"], 42));
    const p = usePagination<string>(fetchFn);

    await p.load({ search: "bre" });

    expect(fetchFn).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      search: "bre",
    });
    expect(p.data.value).toEqual(["a", "b"]);
    expect(p.total.value).toBe(42);
    expect(p.totalPages.value).toBe(3);
    expect(p.loading.value).toBe(false);
  });

  it("goToPage choisit la page que charge l'appel suivant", async () => {
    const fetchFn = vi.fn().mockResolvedValue(response([], 0));
    const p = usePagination<string>(fetchFn);

    p.goToPage(3);
    await p.load();

    expect(p.page.value).toBe(3);
    expect(fetchFn).toHaveBeenLastCalledWith({ page: 3, per_page: 20 });
  });

  it("remet loading à false même en cas d'erreur", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("réseau"));
    const p = usePagination<string>(fetchFn);

    await expect(p.load()).rejects.toThrow("réseau");
    expect(p.loading.value).toBe(false);
  });

  // Audit C-035 : la page vient de l'adresse, qui peut dater d'avant un retrait.
  it("suit la page qu'on lui donne, et ramène une page dépassée à la dernière", async () => {
    const fetchFn = vi.fn().mockResolvedValue(response([], 25));
    const page = ref(7);
    const p = usePagination<string>(fetchFn, { page });
    expect(p.page).toBe(page);
    expect(await p.load()).toBe(false);
    expect(fetchFn).toHaveBeenCalledWith({ page: 7, per_page: 20 });
    expect(page.value).toBe(2);

    // Plus rien du tout : la première page, vide, s'affiche.
    fetchFn.mockResolvedValue(response([], 0));
    expect(await p.load()).toBe(false);
    expect(page.value).toBe(1);
    expect(await p.load()).toBe(true);
    expect(p.total.value).toBe(0);
  });

  // Audit Q-040 : la réponse la plus lente écrasait celle des derniers critères.
  it("garde la réponse de la dernière demande, quel que soit l'ordre d'arrivée", async () => {
    const fetchFn = vi.fn();
    const api = slowly(fetchFn);
    const p = usePagination<string>(fetchFn);
    const old = p.load({ search: "a" });
    void p.load({ search: "ab" });
    await api.answer(1, response(["récent"], 1));
    expect(p.loading.value).toBe(false);
    await api.answer(0, response(["ancien"], 40));
    expect(await old).toBe(false);
    expect(p.data.value).toEqual(["récent"]);
    expect(p.total.value).toBe(1);

    // L'échec d'une demande dépassée ne se dit pas, et n'arrête pas l'attente de la suivante.
    const lost = p.load({ search: "abc" });
    void p.load({ search: "abcd" });
    await api.fail(2);
    await expect(lost).resolves.toBe(false);
    expect(p.loading.value).toBe(true);
    await api.answer(3, response(["dernier"], 1));
    expect(p.data.value).toEqual(["dernier"]);
  });
});
