// Recherche des lots d'une collection et sa page dans l'URL (audit U-029) : le retour depuis une fiche, un
// rechargement ou un lien partagé retrouvent texte, type, « plusieurs exemplaires », tri et page. Le tri n'y figure
// que s'il diffère du tri par défaut de la collection.
import type { Ref } from "vue";
import type { LotQuery } from "@/lib/lots";
import { useQueryState } from "./useQueryState";

export function useLotQueryUrl(
  lotQuery: Ref<LotQuery>,
  defaultSort: () => string,
) {
  const page = useQueryState("page", 1);
  const url = {
    search: useQueryState("q", ""),
    item_type_id: useQueryState("type", ""),
    multiple: useQueryState("multiple", ""),
    sort: useQueryState("sort", ""),
  };

  /** Recherche lue dans l'URL ; sans tri, celui de la collection. */
  function read(): LotQuery {
    return {
      search: url.search.value,
      item_type_id: url.item_type_id.value,
      multiple: url.multiple.value === "true",
      sort: url.sort.value || defaultSort(),
    };
  }

  /** Recherche écrite dans l'URL, qui repart de la page 1. */
  function write() {
    const q = lotQuery.value;
    url.search.value = q.search.trim();
    url.item_type_id.value = q.item_type_id;
    url.multiple.value = q.multiple ? "true" : "";
    url.sort.value = q.sort === defaultSort() ? "" : q.sort;
    page.value = 1;
  }

  return { page, read, write };
}
