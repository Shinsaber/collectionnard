<template>
  <AppSpinner v-if="loading" />
  <!-- Sous `md`, le bas de la page réserve la place du bouton flottant (3,5 rem, posé à 5,5 rem au-dessus de
       la zone de sécurité) en plus des 7 rem de la coquille : la pagination n'est plus dessous (audit U-002). -->
  <div
    v-else-if="collection"
    class="max-md:pb-[calc(2.5rem+env(safe-area-inset-bottom))]"
    data-test="collection-page"
  >
    <RouterLink
      to="/collections"
      class="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-link pointer-coarse:min-h-11"
    >
      <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i>
      {{ t("layout.nav.collections") }}
    </RouterLink>

    <PageHeader :title="collection.name" :meta="countLabel">
      <template #subtitle>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="rounded-full bg-tint px-2.5 py-0.5 font-mono text-[11px] uppercase text-tint-ink"
            >{{ typeTitle(collection.collection_type, lang) || "?" }}</span
          >
          <p v-if="collection.description" class="text-[15px] text-muted">
            {{ collection.description }}
          </p>
        </div>
      </template>
      <template #actions>
        <ElButton data-test="share-button" @click="shareVisible = true">
          <i
            class="pi mr-2"
            :class="
              collection.visibility === 'private' ? 'pi-lock' : 'pi-globe'
            "
            aria-hidden="true"
          ></i>
          {{ t("sharing.share.button") }}
        </ElButton>
        <ElButton
          type="primary"
          class="max-md:hidden!"
          @click="addVisible = true"
        >
          <i class="pi pi-plus mr-2" aria-hidden="true"></i>
          {{ t("collections.detail.addItem") }}
        </ElButton>
        <!-- Export, modification et suppression regroupés (retours v0.4.0). -->
        <CollectionMoreMenu
          :export-run="exportCollection"
          @edit="openEditCollection"
          @delete="confirmDeleteCollection"
        />
      </template>
    </PageHeader>

    <ElTabs v-model="tab">
      <ElTabPane :label="t('stats.itemsTab')" name="items">
        <CollectionItemsToolbar
          v-model="lotQuery"
          :selecting="selection.active"
          :types="filterTypes"
          :specialized-type-id="
            collection ? specializedTypeId(collection) : undefined
          "
          @change="onFilter"
          @update:selecting="selection.setActive"
        />
        <CollectionItemList
          :items="items.data.value"
          :empty-text="filtered ? t('collections.toolbar.noMatch') : undefined"
          :schema="schema"
          :loading="items.loading.value"
          :lendable="lendable"
          :selection="selection"
          @edit="(ci) => lotDialogs?.open('edit', ci)"
          @split="(ci) => lotDialogs?.open('split', ci)"
          @merge="(ci) => lotDialogs?.open('merge', ci)"
          @lend="(ci) => lotDialogs?.open('lend', ci)"
          @loans="(ci) => lotDialogs?.open('loans', ci)"
          @remove="confirmRemove"
          @receive-gift="(ci, g) => lotDialogs?.open('receive', ci, g)"
          @decline-gift="(ci, g) => lotDialogs?.decline(ci, g)"
        />
        <ElPagination
          class="mt-4 justify-center md:justify-end"
          hide-on-single-page
          :layout="isMobile ? 'prev, pager, next' : 'total, prev, pager, next'"
          :pager-count="isMobile ? 5 : 7"
          :total="items.total.value"
          :page-size="items.perPage.value"
          :current-page="items.page.value"
          @current-change="onPageChange"
        />
      </ElTabPane>
      <ElTabPane :label="t('stats.tab')" name="stats" lazy>
        <CollectionStatsPanel
          :load="loadStats"
          :schema="schema"
          :version="statsVersion"
        />
      </ElTabPane>
    </ElTabs>

    <!-- Hors des onglets, dont le contenu rogné empêcherait la barre de coller au bas de l'écran. -->
    <LotSelectionBar
      v-if="selection.active && tab === 'items'"
      :collection="collection"
      :selection="selection"
      @changed="afterChange"
    />

    <!-- Mobile : ajout en bouton flottant, au-dessus de la barre d'onglets. -->
    <button
      v-if="!selection.active"
      type="button"
      class="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 flex h-14 items-center gap-2 rounded-2xl bg-primary px-5 font-semibold text-primary-ink shadow-primary md:hidden"
      data-fab
      @click="addVisible = true"
    >
      <i class="pi pi-plus" aria-hidden="true"></i>
      {{ t("collections.detail.addItem") }}
    </button>

    <CollectionShareDialog
      v-model:visible="shareVisible"
      :collection="collection"
      @saved="(c) => (collection = c)"
    />

    <CollectionAddItemDialog
      v-model:visible="addVisible"
      :collection-id="id"
      :schema="schema"
      :allowed-type-ids="accepted"
      @added="afterChange"
    />

    <CollectionEditDialog
      v-model:visible="colDialogVisible"
      :collection="collection"
      @saved="onCollectionSaved"
    />

    <!-- Lots : modifier, scinder, fusionner, prêter, prêts, cadeau reçu. -->
    <LotDialogs
      ref="lotDialogs"
      :collection-id="id"
      :schema="schema"
      @changed="afterChange"
    />
  </div>
  <LoadError
    v-else-if="loadError"
    :error="loadError"
    :not-found-text="t('collections.detail.notFound')"
    :back="{ to: '/collections', label: t('layout.nav.collections') }"
    @retry="loadCollection"
  />
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { collectionApi, importExportApi, statsApi } from "@/api/client";
import { usePagination } from "@/composables/usePagination";
import { useLang } from "@/composables/useLang";
import { usePageTitle } from "@/composables/usePageTitle";
import { useAnnounce } from "@/composables/useAnnounce";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useQueryState } from "@/composables/useQueryState";
import { useLotSelection } from "@/composables/useLotSelection";
import { useLotQueryUrl } from "@/composables/useLotQueryUrl";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import { isLendable, itemLabel, typeTitle, type Schema } from "@/lib/schema";
import { DEFAULT_LOT_SORT, emptyLotQuery, lotQueryParams } from "@/lib/lots";
import { acceptedTypeIds, specializedTypeId } from "@/lib/collections";
import { useMetaTypes } from "@/stores/metaTypes";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import type { ExportFormat } from "@/components/common/ExportButton.vue";
import CollectionMoreMenu from "@/components/collection/CollectionMoreMenu.vue";
import CollectionAddItemDialog from "@/components/collection/CollectionAddItemDialog.vue";
import CollectionItemList from "@/components/collection/CollectionItemList.vue";
import CollectionItemsToolbar from "@/components/collection/CollectionItemsToolbar.vue";
import CollectionEditDialog from "@/components/collection/CollectionEditDialog.vue";
import LotSelectionBar from "@/components/collection/LotSelectionBar.vue";
import LotDialogs from "@/components/collection/LotDialogs.vue";
import CollectionShareDialog from "@/components/sharing/CollectionShareDialog.vue";
import { defaultDelimiter } from "@/lib/csv";
import type { Collection, CollectionItem } from "@/api/types";

// Onglet Statistiques : ECharts n'est téléchargé qu'à sa première ouverture.
const CollectionStatsPanel = defineAsyncComponent(
  () => import("@/components/stats/CollectionStatsPanel.vue"),
);

const props = defineProps<{ id: string }>();
const { t } = useI18n();
const router = useRouter();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { announce } = useAnnounce();
const { confirm } = useConfirmDialog();
const isMobile = useMediaQuery(MOBILE_QUERY);

const collection = ref<Collection | null>(null);
const loading = ref(true);
usePageTitle(() => collection.value?.name);
/** Échec du chargement, montré à la place de la page (audit U-027). */
const loadError = ref<unknown>(null);

// Recherche et tri des lots (P7-1) : type d'item, texte, lots de plusieurs exemplaires.
const lotQuery = ref(emptyLotQuery());
const filtered = computed(() =>
  Object.keys(lotQueryParams(lotQuery.value)).some((k) => k !== "sort"),
);

// Onglet, page et recherche des lots dans l'URL : le retour depuis une fiche les retrouve (audit U-029).
const tab = useQueryState<"items" | "stats">("tab", "items");
const lotUrl = useLotQueryUrl(
  lotQuery,
  () => collection.value?.default_sort || DEFAULT_LOT_SORT,
);
const metaTypes = useMetaTypes();
/** Types d'item proposés : ceux que la collection accepte (tous si rien ne les limite). */
const accepted = computed(() =>
  collection.value ? acceptedTypeIds(collection.value) : [],
);
const filterTypes = computed(() => {
  const allowed = accepted.value;
  return allowed.length
    ? metaTypes.itemTypes.filter((it) => allowed.includes(it.id))
    : metaTypes.itemTypes;
});

/** Le compte de l'en-tête reste le total : celui des lots trouvés est annoncé (audit U-028). */
function onFilter() {
  lotUrl.write();
  items.goToPage(1);
  items
    .load()
    .then(() => announce(t("collections.toolbar.results", items.total.value)))
    .catch((e) => notifyError(e, t("collections.loadFailed")));
}

const items = usePagination((params: Record<string, unknown>) =>
  collectionApi.listItems(props.id, {
    ...params,
    ...lotQueryParams(lotQuery.value),
  }),
);

const schema = computed(
  () =>
    collection.value?.collection_type?.attributes_schema as Schema | undefined,
);

const exportCollection = (format: ExportFormat) =>
  importExportApi.exportCollection(props.id, format, {
    delimiter: defaultDelimiter(lang.value),
    lang: lang.value,
  });

const loadStats = () => statsApi.collection(props.id);
const addVisible = ref(false);
const shareVisible = ref(false);
// Incrémenté à chaque modification : l'onglet Statistiques se recharge.
const statsVersion = ref(0);

const selection = useLotSelection();

// Dialogues d'un lot (P7-1, P7-3, P7-4b).
const lotDialogs = ref<InstanceType<typeof LotDialogs> | null>(null);
/** Le type de la collection ouvre les prêts (`x-lendable`). */
const lendable = computed(() => isLendable(schema.value));

/** « 12 items », ou « 12 items · 45 exemplaires » quand des lots en comptent plusieurs. */
const countLabel = computed(() => {
  const c = collection.value;
  if (!c) return "";
  const items = t("collections.itemCount", c.item_count);
  return c.copy_count > c.item_count
    ? `${items} · ${t("collections.lots.copies", c.copy_count)}`
    : items;
});

// ── Collection elle-même : modification, suppression (menu « Plus ») ──
const colDialogVisible = ref(false);

function openEditCollection() {
  colDialogVisible.value = true;
}

/** Collection modifiée : son tri par défaut et ses types acceptés s'appliquent à la liste. */
function onCollectionSaved(c: Collection) {
  collection.value = c;
  lotQuery.value = {
    ...emptyLotQuery(),
    sort: c.default_sort || DEFAULT_LOT_SORT,
  };
  onFilter();
}

async function confirmDeleteCollection() {
  if (!collection.value) return;
  const ok = await confirm({
    message: t("collections.detail.confirmDelete", {
      name: collection.value.name,
    }),
    confirmText: t("common.delete"),
    danger: true,
  });
  if (!ok) return;
  try {
    await collectionApi.delete(props.id);
    notifySuccess(t("collections.detail.deleted"));
    await router.push("/collections");
  } catch (e) {
    notifyError(e);
  }
}

async function loadCollection() {
  loading.value = true;
  loadError.value = null;
  try {
    collection.value = await collectionApi.get(props.id); // collection_type est toujours joint par l'API
    lotQuery.value = lotUrl.read();
    items.goToPage(lotUrl.page.value);
    metaTypes.loadItemTypes().catch((e) => notifyError(e));
    await items.load();
  } catch (e) {
    loadError.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(loadCollection);

function onPageChange(p: number) {
  lotUrl.page.value = p;
  items.goToPage(p);
  items.load().catch((e) => notifyError(e, t("collections.loadFailed")));
}

async function refreshCollection() {
  try {
    collection.value = await collectionApi.get(props.id);
  } catch (e) {
    notifyError(e, t("collections.detail.unavailable"));
  }
}

/** Après un ajout ou un retrait : liste et compteur de la collection. */
async function afterChange() {
  statsVersion.value++;
  await items.load().catch((e) => notifyError(e, t("collections.loadFailed")));
  await refreshCollection();
}

function ciLabel(ci: CollectionItem): string {
  return itemLabel(ci.item, lang.value);
}

async function confirmRemove(ci: CollectionItem) {
  const ok = await confirm({
    message: t("collections.detail.confirmRemove", { label: ciLabel(ci) }),
    confirmText: t("collections.detail.remove"),
    danger: true,
  });
  if (!ok) return;
  try {
    await collectionApi.removeLot(props.id, ci.id);
    notifySuccess(t("collections.detail.itemRemoved"));
    await afterChange();
  } catch (e) {
    notifyError(e);
  }
}
</script>
