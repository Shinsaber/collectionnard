<template>
  <!-- Collection regroupée par parent (version 1.0, lot 6) : un panneau repliable par parent, puis les lots qui n'en
       ont pas. Les attributs et événements non déclarés vont à la liste des lots de chaque groupe. -->
  <div data-test="collection-groups">
    <LoadError v-if="loadError" :error="loadError" @retry="load" />
    <AppSpinner v-else-if="!groups" />
    <p
      v-else-if="!groups.total && !groups.without_parent"
      class="rounded-2xl bg-surface p-6 text-muted shadow-card"
      data-test="groups-empty"
    >
      {{ t("groups.empty") }}
    </p>
    <div v-else class="flex flex-col gap-3" :aria-busy="loading">
      <!-- `clip`, pas `hidden` : l'en-tête d'un groupe déplié colle au haut de l'écran. -->
      <ul class="overflow-clip rounded-2xl bg-surface shadow-card">
        <CollectionGroupCard
          v-for="g in groups.data"
          :key="g.item.id"
          v-bind="$attrs"
          :parent="{ ...g.item, item_type: type }"
          :group="g"
          :params="{ ...query, parent: g.item.id }"
          :load-lots="loadLots"
          :version="version"
          :open="open.includes(g.item.id)"
          :collection="collection"
          @toggle="toggle(g.item.id)"
          @added="emit('added')"
        />
        <CollectionGroupCard
          v-if="groups.without_parent && page >= groups.total_pages"
          :key="NO_GROUP"
          v-bind="$attrs"
          :lots="groups.without_parent"
          :params="{ ...query, parent: NO_GROUP, group_by: type.id }"
          :load-lots="loadLots"
          :version="version"
          :open="open.includes(NO_GROUP)"
          @toggle="toggle(NO_GROUP)"
        />
      </ul>
      <ElPagination
        class="justify-center md:justify-end"
        hide-on-single-page
        :layout="isMobile ? 'prev, pager, next' : 'total, prev, pager, next'"
        :pager-count="isMobile ? 5 : 7"
        :total="groups.total"
        :page-size="groups.per_page"
        :current-page="page"
        @current-change="(p: number) => (page = p)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useAnnounce } from "@/composables/useAnnounce";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import { useQueryState } from "@/composables/useQueryState";
import { NO_GROUP, type GroupLoader } from "@/lib/grouping";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import CollectionGroupCard from "./CollectionGroupCard.vue";
import type {
  Collection,
  CollectionGroups,
  CollectionItem,
  ItemType,
  PaginatedResponse,
} from "@/api/types";

defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{
    /** Type des parents. */
    type: ItemType;
    loadGroups: GroupLoader;
    loadLots: (
      params: Record<string, unknown>,
    ) => Promise<PaginatedResponse<CollectionItem>>;
    /** Recherche en cours : elle choisit les groupes et leurs lots. */
    query?: Record<string, string>;
    /** Change après une écriture : groupes et lots ouverts se relisent. */
    version?: number;
    /** Ma collection : les manquants d'un groupe et de quoi le compléter. */
    collection?: Collection;
  }>(),
  { query: () => ({}), version: 0, collection: undefined },
);
const emit = defineEmits<{ added: [] }>();

const { t } = useI18n();
const { announce } = useAnnounce();
const isMobile = useMediaQuery(MOBILE_QUERY);

// Page et groupes ouverts dans l'URL : le retour depuis une fiche les retrouve (audit U-029).
const page = useQueryState("page", 1);
const openIds = useQueryState("open", "");
const open = computed(() => openIds.value.split(",").filter(Boolean));
function toggle(id: string) {
  const ids = open.value;
  openIds.value = (
    ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
  ).join(",");
}

const groups = ref<CollectionGroups | null>(null);
const loading = ref(false);
const loadError = ref<unknown>(null);
let last = 0;

async function load() {
  const call = ++last;
  loading.value = true;
  loadError.value = null;
  try {
    const res = await props.loadGroups({
      ...props.query,
      group_by: props.type.id,
      page: page.value,
      per_page: 20,
    });
    if (call !== last) return; // une demande plus récente est partie
    // Dernière page vidée par un retrait : la précédente.
    if (!res.data.length && page.value > 1 && res.total_pages < page.value) {
      page.value = Math.max(1, res.total_pages);
      return;
    }
    groups.value = res;
    announce(t("groups.results", res.total));
  } catch (e) {
    if (call === last) loadError.value = e;
  } finally {
    if (call === last) loading.value = false;
  }
}

// Une source par valeur : un tableau rendu par une seule fonction serait neuf à chaque rendu du parent, et relu.
watch(
  [() => props.type.id, () => JSON.stringify(props.query)],
  () => (page.value = 1),
);
watch(
  [
    () => props.type.id,
    () => JSON.stringify(props.query),
    () => props.version,
    page,
  ],
  load,
  { immediate: true },
);
</script>
