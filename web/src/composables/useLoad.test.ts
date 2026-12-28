import { slowly } from "../../tests/slowApi";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useLoad } from "./useLoad";

describe("useLoad", () => {
  it("est occupé le temps du chargement, puis garde l'échec sans le relancer", async () => {
    const failure = new Error("réseau");
    const fetchData = vi.fn().mockRejectedValueOnce(failure);
    const { loading, error, load } = useLoad(fetchData);
    expect(loading.value).toBe(true);
    const pending = load();
    expect(loading.value).toBe(true);
    await expect(pending).resolves.toBe(false);
    expect(loading.value).toBe(false);
    expect(error.value).toBe(failure);
  });

  it("efface l'échec dès le chargement suivant", async () => {
    const fetchData = vi
      .fn()
      .mockRejectedValueOnce(new Error("réseau"))
      .mockResolvedValue(undefined);
    const { error, load } = useLoad(fetchData);
    await load();
    const again = load();
    expect(error.value).toBeNull();
    await again;
    expect(error.value).toBeNull();
    expect(fetchData).toHaveBeenCalledTimes(2);
  });

  // Audit Q-040 : la réponse la plus lente écrasait la bonne.
  it("n'écrit que le résultat de la dernière demande", async () => {
    const get = vi.fn();
    const api = slowly(get);
    const shown = ref("");
    const { loading, error, load } = useLoad(async (id: string) => {
      const value = await get(id);
      return () => (shown.value = value);
    });
    void load("a");
    void load("b");
    await api.answer(1, "b");
    expect(shown.value).toBe("b");
    expect(loading.value).toBe(false);
    await api.answer(0, "a");
    expect(shown.value).toBe("b");

    void load("c");
    void load("d");
    await api.fail(2);
    expect(error.value).toBeNull();
    expect(loading.value).toBe(true);
    await api.answer(3, "d");
    expect(shown.value).toBe("d");
  });

  it("s'abandonne : rien ne s'écrit, plus rien n'attend", async () => {
    const get = vi.fn();
    const api = slowly(get);
    const shown = ref("");
    const { loading, load, cancel } = useLoad(
      async () => {
        const value = await get();
        return () => (shown.value = value);
      },
      { idle: true },
    );
    expect(loading.value).toBe(false);
    void load();
    cancel();
    expect(loading.value).toBe(false);
    await api.answer(0, "tard");
    expect(shown.value).toBe("");
  });
});
