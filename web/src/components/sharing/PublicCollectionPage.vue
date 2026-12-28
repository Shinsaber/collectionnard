<template>
  <AppSpinner v-if="loading" />
  <LoadError v-else-if="loadError" :error="loadError" @retry="load" />
  <h1
    v-else-if="!collection"
    class="rounded-2xl bg-surface p-6 text-muted shadow-card"
    data-test="public-not-found"
  >
    {{ t("sharing.public.notFound") }}
  </h1>
  <div v-else class="flex flex-col gap-4">
    <ElAlert
      v-if="shared"
      type="info"
      :closable="false"
      show-icon
      :title="t('sharing.public.shared')"
    />
    <PageHeader
      :title="collection.name"
      :meta="t('collections.itemCount', collection.item_count)"
    >
      <template #subtitle>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="rounded-full bg-tint px-2.5 py-0.5 font-mono text-[11px] uppercase text-tint-ink"
            >{{ typeTitle(collection.collection_type, lang) || "?" }}</span
          >
          <RouterLink
            :to="`/u/${collection.owner.username}`"
            class="flex items-center gap-1.5 text-sm font-semibold text-link pointer-coarse:min-h-11"
            data-test="public-owner"
          >
            <UserAvatar :user="collection.owner" :size="22" />
            {{
              t("sharing.public.by", {
                name:
                  collection.owner.display_name || collection.owner.username,
              })
            }}
          </RouterLink>
          <p v-if="collection.description" class="text-[15px] text-muted">
            {{ collection.description }}
          </p>
        </div>
      </template>
    </PageHeader>

    <ElTabs v-model="tab">
      <ElTabPane :label="t('stats.itemsTab')" name="items">
        <GroupBySelect
          v-model="grouping.selected.value"
          class="mb-4"
          :options="grouping.options.value"
        />
        <CollectionGroups
          v-if="grouping.current.value"
          v-bind="listProps"
          :type="grouping.current.value"
          :load-groups="loadGroups"
          :load-lots="loadItems"
          :version="version"
        />
        <LoadError v-else-if="listError" :error="listError" @retry="loadList" />
        <CollectionItemList
          v-else
          v-bind="listProps"
          :items="items.data.value"
          :loading="items.loading.value"
        />
        <ElPagination
          v-if="!grouping.current.value"
          class="mt-4 justify-end"
          hide-on-single-page
          layout="prev, pager, next"
          :total="items.total.value"
          :page-size="items.perPage.value"
          :current-page="items.page.value"
          @current-change="items.goToPage"
        />
      </ElTabPane>
      <ElTabPane :label="t('stats.tab')" name="stats" lazy>
        <CollectionStatsPanel
          :load="loadStats"
          :schema="schema"
          :link-items="auth.isAuthenticated"
        />
      </ElTabPane>
    </ElTabs>

    <ReserveDialog
      v-if="collection.can_reserve"
      v-model:visible="reserveVisible"
      :collection-id="collection.id"
      :lot="reserveLot"
      :label="reserveLot ? itemLabel(reserveLot.item, lang) : ''"
      @done="reload"
    />
  </div>
</template>

<script setup lang="ts">
// Collection lue par un autre que son propriétaire (P4-2), en lecture seule : page publique
// ou lien de partage selon les fonctions de chargement. Les champs cachés sont déjà retirés
// par le serveur (schéma et attributs) : rien n'est filtré ici.
import { computed, defineAsyncComponent, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { usePageTitle } from "@/composables/usePageTitle";
import { useGrouping } from "@/composables/useGrouping";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import { usePagination } from "@/composables/usePagination";
import { useQueryState } from "@/composables/useQueryState";
import { useAuthStore } from "@/stores/auth";
import { itemLabel, typeTitle, type Schema } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import type { GroupLoader } from "@/lib/grouping";
import CollectionGroups from "@/components/collection/CollectionGroups.vue";
import CollectionItemList from "@/components/collection/CollectionItemList.vue";
import GroupBySelect from "@/components/collection/GroupBySelect.vue";
import UserAvatar from "@/components/account/UserAvatar.vue";
import ReserveDialog from "@/components/gifts/ReserveDialog.vue";
import type {
  CollectionItem,
  CollectionStats,
  PaginatedResponse,
  PublicCollection,
} from "@/api/types";

// ECharts n'est téléchargé qu'à l'ouverture de l'onglet Statistiques.
const CollectionStatsPanel = defineAsyncComponent(
  () => import("@/components/stats/CollectionStatsPanel.vue"),
);

const props = defineProps<{
  loadCollection: () => Promise<PublicCollection>;
  loadItems: (
    params: Record<string, unknown>,
  ) => Promise<PaginatedResponse<CollectionItem>>;
  loadGroups: GroupLoader;
  loadStats: () => Promise<CollectionStats>;
  /** Ouverte par un lien de partage (bandeau d'information). */
  shared?: boolean;
}>();
const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
const auth = useAuthStore();

const collection = ref<PublicCollection | null>(null);
usePageTitle(() => collection.value?.name);
const loading = ref(true);
/** Échec du chargement, montré à la place de la page (audit U-027). */
const loadError = ref<unknown>(null);
// Onglet, page et regroupement dans l'adresse : le retour d'une fiche les retrouve (audit C-035). La page est aussi
// celle des groupes (`CollectionGroups`).
const tab = useQueryState<"items" | "stats">("tab", "items");
const page = useQueryState("page", 1);
const items = usePagination(
  (params: Record<string, unknown>) => props.loadItems(params),
  { page },
);
/** Page de lots, après le premier chargement : son échec se dit à la place de la liste (audit U-027). */
const { error: listError, load: loadList } = useLoad(() => items.load());
// Regroupement par parent (version 1.0, lot 6) : celui de la collection, ou celui du lecteur.
const grouping = useGrouping(
  (p) => props.loadGroups(p),
  useQueryState("group", ""),
);
const version = ref(0);
const schema = computed(
  () =>
    collection.value?.collection_type?.attributes_schema as Schema | undefined,
);

function isNotFound(e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status;
  return status === 404 || status === 400;
}

/** Invisible ou inconnue : « introuvable » ; toute autre erreur : l'échec, à réessayer (audit U-027). */
async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    collection.value = await props.loadCollection();
    // Sans les choix de regroupement, la liste simple reste lisible.
    await grouping.refresh().catch((e) => notifyError(e));
    if (!grouping.current.value) await items.load();
  } catch (e) {
    collection.value = null;
    if (!isNotFound(e)) loadError.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

// Cadeaux (P7-4) : un ami du propriétaire réserve un lot de sa liste de souhaits.
const reserveVisible = ref(false);
const reserveLot = ref<CollectionItem | null>(null);
function openReserve(lot: CollectionItem) {
  reserveLot.value = lot;
  reserveVisible.value = true;
}

/** Liste des lots, simple ou d'un groupe. */
const listProps = computed(() => ({
  schema: schema.value,
  readonly: true,
  linkItems: auth.isAuthenticated,
  reservable: !!collection.value?.can_reserve,
  onReserve: openReserve,
}));

/** Réservation faite : les groupes se relisent, ou la liste. */
function reload() {
  version.value++;
  if (!grouping.current.value) loadList();
}

watch(
  () => grouping.current.value?.id,
  () => {
    if (!loading.value) page.value = 1;
  },
);
// Les groupes chargent leurs pages eux-mêmes.
watch([page, () => grouping.current.value?.id], ([, type]) => {
  if (!type) loadList();
});
</script>
