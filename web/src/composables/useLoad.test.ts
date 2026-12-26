import { describe, expect, it, vi } from "vitest";
import { useLoad } from "./useLoad";

describe("useLoad", () => {
  it("est occupé le temps du chargement, puis garde l'échec sans le relancer", async () => {
    const failure = new Error("réseau");
    const fetchData = vi.fn().mockRejectedValueOnce(failure);
    const { loading, error, load } = useLoad(fetchData);
    expect(loading.value).toBe(true);
    const pending = load();
    expect(loading.value).toBe(true);
    await expect(pending).resolves.toBeUndefined();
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
});
