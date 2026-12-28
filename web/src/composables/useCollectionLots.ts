// Lots de la page d'une collection : recherche, tri, page et regroupement (version 1.0, lot 6), tenus dans l'URL
// (audit U-029). Regroupés, ils sont chargés par `CollectionGroups`, que `version` fait relire.
import { computed, ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";
import { collectionApi } from "@/api/client";
import type { Collection } from "@/api/types";
import { DEFAULT_LOT_SORT, emptyLotQuery, lotQueryParams } from "@/lib/lots";
import { useAnnounce } from "./useAnnounce";
import { useGrouping } from "./useGrouping";
import { useLoad } from "./useLoad";
import { useLotQueryUrl } from "./useLotQueryUrl";
import { useNotify } from "./useNotify";
import { usePagination } from "./usePagination";
import { useQueryState } from "./useQueryState";

export function useCollectionLots(
  id: () => string,
  collection: Ref<Collection | null>,
) {
  const { t } = useI18n();
  const { announce } = useAnnounce();
  const { notifyError } = useNotify();

  const query = ref(emptyLotQuery());
  /** Critères de recherche, sans le tri. */
  const search = computed(() => {
    const { sort: _, ...rest } = lotQueryParams(query.value);
    return rest;
  });
  const filtered = computed(() => Object.keys(search.value).length > 0);
  const url = useLotQueryUrl(
    query,
    () => collection.value?.default_sort || DEFAULT_LOT_SORT,
  );
  const list = usePagination((params: Record<string, unknown>) =>
    collectionApi.listItems(id(), {
      ...params,
      ...lotQueryParams(query.value),
    }),
  );
  const groupChoice = useQueryState("group", "");
  const grouping = useGrouping(
    (params) => collectionApi.groups(id(), params),
    groupChoice,
  );
  const version = ref(0);

  /** Page de lots : son échec se dit à la place de la liste, pas des lots d'autres critères (audit U-027). */
  const { error, load: loadList } = useLoad(() => list.load());

  /** Vrai si une page de lots vient de s'afficher (pas en vue regroupée, ni après un échec). */
  async function load(): Promise<boolean> {
    if (!grouping.current.value) return loadList();
    version.value++;
    return false;
  }

  /** Sans les choix de regroupement, la liste simple reste lisible. */
  const loadGrouping = () =>
    grouping
      .refresh()
      .catch((e: unknown) => notifyError(e, t("collections.loadFailed")));

  /** Premier chargement : ce que dit l'URL. */
  async function start() {
    query.value = url.read();
    list.goToPage(url.page.value);
    await loadGrouping();
    await load();
  }

  /** Recherche, tri ou regroupement changé. Le compte de l'en-tête reste le total : celui des lots est annoncé (U-028). */
  function onFilter() {
    url.write();
    list.goToPage(1);
    void load().then((shown) => {
      if (shown && !grouping.current.value)
        announce(t("collections.toolbar.results", list.total.value));
    });
  }

  /** Collection modifiée : son tri, son regroupement et ses types acceptés s'appliquent. */
  async function restart() {
    query.value = {
      ...emptyLotQuery(),
      sort: collection.value?.default_sort || DEFAULT_LOT_SORT,
    };
    groupChoice.value = "";
    await loadGrouping();
    onFilter();
  }

  function onPageChange(p: number) {
    url.page.value = p;
    list.goToPage(p);
    void loadList();
  }

  /** Après un ajout, un retrait ou une modification : un item peut amener un nouveau parent. */
  async function reload() {
    await loadGrouping();
    await load();
  }

  const loadLots = (params: Record<string, unknown>) =>
    collectionApi.listItems(id(), params);
  const loadGroups = (params: Record<string, unknown>) =>
    collectionApi.groups(id(), params);

  return {
    query,
    search,
    filtered,
    list,
    error,
    loadList,
    grouping,
    version,
    start,
    restart,
    reload,
    onFilter,
    onPageChange,
    loadLots,
    loadGroups,
  };
}
