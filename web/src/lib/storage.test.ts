import { afterEach, describe, expect, it, vi } from "vitest";
import { STORAGE, readStored, removeStored, writeStored } from "./storage";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("registre des stockages", () => {
  it("lit, écrit et retire une entrée sous sa clé et dans son stockage", () => {
    writeStored("lang", "en");
    writeStored("scanEntries", "[]");
    expect(localStorage.getItem(STORAGE.lang.key)).toBe("en");
    expect(sessionStorage.getItem(STORAGE.scanEntries.key)).toBe("[]");
    expect(localStorage.getItem(STORAGE.scanEntries.key)).toBeNull();
    expect(readStored("lang")).toBe("en");

    removeStored("lang");
    removeStored("scanEntries");
    expect(readStored("lang")).toBeNull();
    expect(readStored("scanEntries")).toBeNull();
  });

  it("garde les clés déjà employées sur les appareils des membres", () => {
    // Changer une clé ferait perdre la session ou les choix de chacun à la mise à jour.
    expect(STORAGE.accessToken.key).toBe("token");
    expect(STORAGE.refreshToken.key).toBe("refresh_token");
    expect(STORAGE.theme.key).toBe("colec-theme");
    expect(STORAGE.offlineDb.key).toBe("colec-offline");
  });

  it("ne lève rien quand le stockage est indisponible", () => {
    const denied = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(denied);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(denied);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(denied);

    expect(readStored("theme")).toBeNull();
    expect(() => writeStored("theme", "dark")).not.toThrow();
    expect(() => removeStored("theme")).not.toThrow();
  });
});
