import { ref } from "vue";
import type {
  ExternalImportRequest,
  ExternalPlacement,
  ExternalUniverse,
} from "@/api/types";

/**
 * Œuvre choisie pour chaque édition d'un import externe, et univers de ces œuvres (version 1.0, lot 8d). Sans choix, le
 * serveur propose ; les clés sont celles des nœuds d'édition de l'aperçu (`bnf:cb…`).
 */
export function usePlacements() {
  const works = ref<Record<string, ExternalPlacement>>({});
  const universe = ref<ExternalUniverse>();

  /** Note un choix (`null` : l'univers) et rend de quoi l'annuler si l'aperçu échoue. */
  function place(edition: string | null, choice: ExternalPlacement) {
    const before = { works: works.value, universe: universe.value };
    if (edition === null) universe.value = choice;
    else works.value = { ...works.value, [edition]: choice };
    return () => {
      works.value = before.works;
      universe.value = before.universe;
    };
  }

  /** Oublie le choix des éditions retirées de la sélection, que le serveur refuserait. */
  function keepFor(editions: string[]) {
    works.value = Object.fromEntries(
      Object.entries(works.value).filter(([key]) =>
        editions.some((id) => id.endsWith(key.slice(key.indexOf(":") + 1))),
      ),
    );
  }

  function reset() {
    works.value = {};
    universe.value = undefined;
  }

  function request(): Pick<ExternalImportRequest, "placements" | "universe"> {
    return {
      ...(Object.keys(works.value).length ? { placements: works.value } : {}),
      ...(universe.value ? { universe: universe.value } : {}),
    };
  }

  return { place, keepFor, reset, request };
}
