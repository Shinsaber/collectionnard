// Codes lus sur la page « Scanner » (audit U-030) : gardés dans `sessionStorage`, la liste survit à l'ouverture d'une
// fiche ou des sources externes, et au rechargement de l'onglet. « Vider la liste » la retire ; la déconnexion et la
// fin de session l'effacent avec les autres données du compte sur l'appareil (`clearOfflineData`). Stockage
// indisponible (navigation privée, quota) : la liste vit le temps de la page.
import type { Item, ItemCollectionMembership } from "@/api/types";

export interface ScanHit {
  item: Item;
  /** Mes collections contenant l'item ; null tant que non chargées. */
  collections: ItemCollectionMembership[] | null;
}

export type ScanStatus = "loading" | "found" | "missing" | "error";

export interface ScanEntry {
  code: string;
  format: string;
  status: ScanStatus;
  items: ScanHit[];
}

const KEY = "colec-scan-entries";

export function readScanEntries(): ScanEntry[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ScanEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveScanEntries(entries: ScanEntry[]): void {
  try {
    if (entries.length) sessionStorage.setItem(KEY, JSON.stringify(entries));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible : la liste vit le temps de la page */
  }
}

export function clearScanEntries(): void {
  saveScanEntries([]);
}
