<template>
  <AppSpinner v-if="loading" />
  <div v-else-if="item && !loadError" class="flex flex-col gap-7">
    <ItemBreadcrumb :item="item" :title="title" />

    <!-- En-tête : couverture, type et collections, titre, appartenance, tags, actions -->
    <section
      class="flex flex-wrap gap-5 rounded-2xl bg-surface p-4.5 shadow-card sm:gap-8 sm:p-7"
    >
      <!-- La couverture s'agrandit (visionneuse sur toutes les images de la fiche). -->
      <button
        v-if="defaultImageUrl"
        type="button"
        class="shrink-0 self-start"
        :aria-label="t('common.enlarge', { name: title })"
        data-test="cover-enlarge"
        @click="openCover"
      >
        <ItemCover
          :item="item"
          :label="title"
          :width="coverWidth"
          :ratio="defaultImageRatio"
          :alt="t('items.detail.defaultImageAlt', { title })"
        />
      </button>
      <ItemCover
        v-else
        :item="item"
        :label="title"
        :width="coverWidth"
        :ratio="defaultImageRatio"
        :alt="t('items.detail.defaultImageAlt', { title })"
      />
      <ImageLightbox
        v-model:visible="coverViewerOpen"
        :urls="allImageUrls"
        :index="Math.max(0, allImageUrls.indexOf(defaultImageUrl))"
      />
      <div class="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span class="font-mono text-xs uppercase tracking-wider text-muted">{{
            typeTitle(item.item_type, lang) || "?"
          }}</span>
          <button
            type="button"
            class="rounded-full bg-tint px-3.5 py-1.5 text-sm font-semibold text-tint-ink pointer-coarse:min-h-11"
            data-test="collections-pill"
            @click="openTab('collections')"
          >
            {{
              mine.error
                ? t("items.detail.inYourCollections")
                : mine.count
                  ? t("items.detail.inCollections", mine.count)
                  : t("items.detail.inNoCollection")
            }}
          </button>
        </div>
        <h1
          class="text-[28px] font-extrabold leading-none tracking-tight sm:text-[44px]"
        >
          {{ title }}
        </h1>
        <ReviewHeaderSummary
          v-if="reviews.summary?.enabled"
          :summary="reviews.summary"
          :mine="reviews.mine"
          @open="openTab('reviews')"
        />
        <!-- Appartenance : relations de composition entrantes (x-completeness) -->
        <p
          v-if="partOf.length"
          class="text-[15px] text-muted"
          data-test="part-of"
        >
          {{ t("items.detail.partOf") }}
          <template v-for="(p, i) in partOf" :key="p.id">
            <template v-if="i > 0"> · </template>
            <TextLink :to="`/items/${p.id}`" inline class="font-semibold">{{
              p.label
            }}</TextLink>
            <span v-if="p.rank" class="font-mono text-xs">
              {{ t("items.detail.partOfRank", { rank: p.rank }) }}</span
            >
          </template>
        </p>
        <div v-if="item.tags?.length" class="flex flex-wrap gap-2">
          <span
            v-for="tag in item.tags"
            :key="tag.id"
            class="rounded-full bg-soft px-2.5 py-0.5 text-[13px]"
            >{{ tag.name }}</span
          >
        </div>
        <div class="mt-1 flex flex-wrap items-center gap-2.5">
          <ElButton
            type="primary"
            size="large"
            class="max-sm:flex-1"
            @click="addToCollectionVisible = true"
          >
            <i class="pi pi-plus mr-2" aria-hidden="true"></i>
            {{ t("items.detail.addToCollection") }}…
          </ElButton>
          <ItemMoreMenu
            :item-id="item.id"
            :item-label="title"
            @edit="editDialogVisible = true"
            @merged="loadItem(item.id)"
          />
        </div>
      </div>
    </section>

    <ItemAttributes :schema="schema" :attributes="item.attributes" />

    <!-- Onglets : relations, collections, images, historique -->
    <section ref="tabsRef">
      <ElTabs v-model="tab" class="tabs-wrap">
        <ElTabPane
          name="relations"
          :label="`${t('items.detail.relations')} · ${relationsTotal}`"
        >
          <div class="flex flex-col gap-3.5">
            <h2 class="sr-only">{{ t("items.detail.relations") }}</h2>
            <RelationsToolbar
              :item="item"
              :relations="relations"
              :total="relationsTotal"
              :can-edit="auth.canEditCatalog"
              @create="relationActions.createVisible = true"
              @added="relationActions.onPage(relationsPage)"
            />
            <p
              v-if="relations.length === 0"
              class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card"
            >
              {{ t("items.detail.noRelations") }}
            </p>
            <RelationTree
              v-else
              :relations="relations"
              :context-item-id="item.id"
              :show-delete="auth.canEditCatalog"
              @delete="relationActions.confirmDelete"
              @edit="relationActions.openEdit"
            />
            <!-- Au-delà d'une page (nœud très lié : personne, éditeur), pagination serveur. -->
            <ElPagination
              v-if="relationsTotal > RELATIONS_PER_PAGE"
              class="justify-end"
              layout="prev, pager, next"
              :total="relationsTotal"
              :page-size="RELATIONS_PER_PAGE"
              :current-page="relationsPage"
              @current-change="relationActions.onPage"
            />
          </div>
        </ElTabPane>
        <ElTabPane
          name="collections"
          :label="`${t('items.detail.inYourCollections')} · ${mine.error ? '?' : mine.count}`"
        >
          <ItemCollectionsCard
            bare
            :memberships="mine.memberships"
            :error="mine.error"
            @add="addToCollectionVisible = true"
            @retry="mine.load(item.id)"
          />
        </ElTabPane>
        <ElTabPane
          v-if="imageCount > 0"
          name="images"
          :label="`${t('items.detail.images')} · ${imageCount}`"
        >
          <ItemGallery :attributes="item.attributes" :schema="schema" bare />
        </ElTabPane>
        <ElTabPane
          v-if="reviews.summary?.enabled"
          name="reviews"
          :label="`${t('reviews.tab')} · ${reviews.summary.count}`"
          lazy
        >
          <ReviewSection
            :item-id="item.id"
            :summary="reviews.summary"
            @changed="reviews.loadSummary(item!.id)"
          />
        </ElTabPane>
        <ElTabPane
          name="articles"
          :label="`${t('articles.tab')} · ${reviews.articleCount}`"
          lazy
        >
          <ArticleSection
            :item-id="item.id"
            @count="(n) => (reviews.articleCount = n)"
          />
        </ElTabPane>
        <ElTabPane name="history" :label="t('history.title')" lazy>
          <ItemHistoryCard
            :item="item"
            :version="historyVersion"
            bare
            @reverted="(i) => (item = i)"
          />
        </ElTabPane>
      </ElTabs>
    </section>

    <AddToCollectionDialog
      v-model:visible="addToCollectionVisible"
      :item="item"
      :memberships="mine.memberships"
      @added="mine.load(item.id)"
    />
    <RelationCreateDialog
      v-model:visible="relationActions.createVisible"
      :item="item"
      :relations="relations"
      @created="relationActions.reload"
    />
    <RelationEditDialog
      v-model:visible="relationActions.editVisible"
      :relation="relationActions.editing"
      :item="item"
      @updated="relationActions.reload"
    />
    <ItemEditDialog
      v-model:visible="editDialogVisible"
      :item="item"
      :item-types="[]"
      :propose="!auth.canEditCatalog"
      @saved="loadItem(item!.id)"
    />
  </div>
  <LoadError
    v-else-if="loadError"
    :error="loadError"
    :not-found-text="t('items.detail.notFound')"
    :back="{ to: '/items', label: t('layout.nav.catalog') }"
    @retry="loadItem(id)"
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import TextLink from "@/components/common/TextLink.vue";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import ItemBreadcrumb from "@/components/item/ItemBreadcrumb.vue";
import { useRouter } from "vue-router";
import { extractApiError, itemApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useLang } from "@/composables/useLang";
import { usePageTitle } from "@/composables/usePageTitle";
import { useItemCollections } from "@/composables/useItemCollections";
import { useLoad } from "@/composables/useLoad";
import { useQueryState } from "@/composables/useQueryState";
import {
  MOBILE_QUERY,
  prefersReducedMotion,
  useMediaQuery,
} from "@/composables/useMediaQuery";
import {
  RELATIONS_PER_PAGE,
  useItemRelations,
} from "@/composables/useItemRelations";
import { useItemImages } from "@/composables/useItemImages";
import { useItemReviews } from "@/composables/useItemReviews";
import { useRelationActions } from "@/composables/useRelationActions";
import { partOf as partOfRelations } from "@/lib/relations";
import { itemLabel, typeTitle, type Schema } from "@/lib/schema";
import ImageLightbox from "@/components/common/ImageLightbox.vue";
import ItemCover from "@/components/item/ItemCover.vue";
import ItemCollectionsCard from "@/components/item/ItemCollectionsCard.vue";
import ItemEditDialog from "@/components/item/ItemEditDialog.vue";
import ItemGallery from "@/components/item/ItemGallery.vue";
import ItemHistoryCard from "@/components/item/ItemHistoryCard.vue";
import ItemAttributes from "@/components/item/ItemAttributes.vue";
import ItemMoreMenu from "@/components/item/ItemMoreMenu.vue";
import AddToCollectionDialog from "@/components/item/AddToCollectionDialog.vue";
import RelationCreateDialog from "@/components/item/RelationCreateDialog.vue";
import RelationEditDialog from "@/components/item/RelationEditDialog.vue";
import RelationTree from "@/components/item/RelationTree.vue";
import RelationsToolbar from "@/components/item/RelationsToolbar.vue";
// Avis et articles à la demande (audit Q-021).
import { ArticleSection, ReviewSection } from "@/components/review/lazy";
import ReviewHeaderSummary from "@/components/review/ReviewHeaderSummary.vue";
import type { Item } from "@/api/types";

const props = defineProps<{ id: string }>();
const { t } = useI18n();
const auth = useAuthStore();
const router = useRouter();
const { lang } = useLang();
const isMobile = useMediaQuery(MOBILE_QUERY);

const item = ref<Item | null>(null);
// Incrémenté après chaque écriture (fiche, relations) : l'historique est relu.
const historyVersion = ref(0);
// Relations paginées par l'API (audit Q-001) : total pour l'onglet, page courante.
const {
  relations,
  membership,
  total: relationsTotal,
  page: relationsPage,
  load: fetchRelations,
  remove: forgetRelation,
} = useItemRelations();
// Mes collections qui contiennent l'item.
const mine = reactive(useItemCollections());
// Notes du premier bloc et compteur des actualités (composables/useItemReviews).
const reviews = reactive(useItemReviews());

const editDialogVisible = ref(false);
const addToCollectionVisible = ref(false);

const coverWidth = computed(() => (isMobile.value ? 108 : 200));

const schema = computed(
  () => item.value?.item_type?.attributes_schema as Schema | undefined,
);
const title = computed(() =>
  item.value ? itemLabel(item.value, lang.value) : "",
);
usePageTitle(() => title.value);

type Tab =
  "relations" | "collections" | "images" | "reviews" | "articles" | "history";
const tab = useQueryState<Tab>("tab", "relations");
const tabsRef = ref<HTMLElement | null>(null);

/** Ouvre un onglet et le fait défiler à l'écran (pastille des collections). */
async function openTab(name: Tab) {
  tab.value = name;
  await nextTick();
  tabsRef.value?.scrollIntoView?.({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
}

/** Appartenance : relations entrantes `x-completeness`, lues à part (lib/relations, audit Q-022). */
const partOf = computed(() =>
  partOfRelations(membership.value, item.value?.id, lang.value),
);

// Couverture, visionneuse et compteur de l'onglet « Images » (composables/useItemImages).
const {
  imageCount,
  defaultImageUrl,
  allImageUrls,
  defaultImageRatio,
  coverViewerOpen,
  openCover,
} = useItemImages(item, schema);

// Création, modification, suppression et pagination des relations (composables/useRelationActions).
const relationActions = reactive(
  useRelationActions(
    item,
    { load: fetchRelations, remove: forgetRelation, page: relationsPage },
    () => historyVersion.value++,
  ),
);

// Un échec se montre à la place de la page (audit U-027) ; la réponse d'une fiche quittée se perd (Q-040).
const {
  loading,
  error: loadError,
  load: loadItem,
} = useLoad(async (id: string) => {
  try {
    const [i] = await Promise.all([itemApi.get(id), fetchRelations(id)]);
    return () => {
      item.value = i;
      historyVersion.value++;
      mine.load(id);
      reviews.load(id);
    };
  } catch (e) {
    // Fiche fusionnée dans une autre : son ancienne adresse y mène.
    const kept = extractApiError(e).mergedInto;
    if (kept) return () => router.replace(`/items/${kept}`);
    throw e;
  }
});

onMounted(() => loadItem(props.id));
watch(
  () => props.id,
  (newId) => loadItem(newId),
);
</script>
