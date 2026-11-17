import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearScanEntries,
  readScanEntries,
  saveScanEntries,
  type ScanEntry,
} from "./scanEntries";

const entry: ScanEntry = {
  code: "9782203001169",
  format: "ean_13",
  status: "missing",
  items: [],
};

describe("scanEntries", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it("garde la liste le temps de la session de l'onglet, et l'efface", () => {
    expect(readScanEntries()).toEqual([]);
    saveScanEntries([entry]);
    expect(readScanEntries()).toEqual([entry]);
    clearScanEntries();
    expect(sessionStorage.length).toBe(0);
    expect(readScanEntries()).toEqual([]);
  });

  it("ignore une valeur illisible", () => {
    sessionStorage.setItem("colec-scan-entries", "{pas du json");
    expect(readScanEntries()).toEqual([]);
    sessionStorage.setItem("colec-scan-entries", '{"code":"1"}');
    expect(readScanEntries()).toEqual([]);
  });

  it("se passe d'un stockage indisponible", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refusé");
    });
    expect(() => saveScanEntries([entry])).not.toThrow();
    expect(readScanEntries()).toEqual([]);
  });
});
