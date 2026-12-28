import { beforeEach, describe, expect, it, vi } from "vitest";

const message = vi.hoisted(() => vi.fn());
vi.mock("element-plus", () => ({ ElMessage: message }));

import { useLang } from "./useLang";
import { useNotify } from "./useNotify";

describe("useNotify", () => {
  beforeEach(() => message.mockReset());

  it("n'affiche rien pour une session perdue (redirection vers la connexion)", () => {
    const { notifyError } = useNotify();
    notifyError(Object.assign(new Error("401"), { sessionExpired: true }));
    expect(message).not.toHaveBeenCalled();
    notifyError(new Error("boom"));
    expect(message).toHaveBeenCalledTimes(1);
  });

  // Audit Q-061 : l'espace avant les deux-points, propre au français, s'écrivait aussi en anglais.
  it("sépare le titre du détail selon la langue", async () => {
    const { setLang } = useLang();
    const { notifySuccess } = useNotify();
    notifySuccess("Importé", "3 items");
    await setLang("en");
    notifySuccess("Imported", "3 items");
    await setLang("fr");
    expect(message.mock.calls.map(([m]) => m.message)).toEqual([
      "Importé : 3 items",
      "Imported: 3 items",
    ]);
  });
});
