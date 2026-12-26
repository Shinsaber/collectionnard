<template>
  <div>
    <PageHeader
      :eyebrow="today"
      :title="t('dashboard.greeting', { name: auth.user?.username ?? '' })"
    >
      <template #actions>
        <ElInput
          v-model="search"
          size="large"
          class="w-full! sm:w-80!"
          :placeholder="t('dashboard.searchPlaceholder')"
          :aria-label="t('common.search')"
          @keyup.enter="goSearch"
        >
          <template #prefix>
            <i class="pi pi-search" aria-hidden="true"></i>
          </template>
        </ElInput>
      </template>
    </PageHeader>

    <AppSpinner v-if="loading" />

    <template v-else>
      <!-- Chiffres clés -->
      <div class="mb-7" data-test="dashboard-stats">
        <AppSpinner v-if="stats.loading" />
        <LoadError
          v-else-if="stats.error"
          :error="stats.error"
          @retry="stats.load"
        />
        <div v-else class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <div
            v-for="s in statTiles"
            :key="s.label"
            class="flex flex-col gap-1.5 rounded-2xl bg-surface px-4 py-3.5 shadow-card lg:px-5 lg:py-4.5"
          >
            <span
              class="font-mono text-[11px] uppercase tracking-wider text-muted"
              >{{ s.label }}</span
            >
            <span
              class="text-[28px] font-extrabold leading-none tracking-tight lg:text-4xl"
              >{{ s.value.toLocaleString(lang) }}</span
            >
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-start gap-6">
        <!-- Ajoutés récemment -->
        <section
          class="flex min-w-0 flex-[3_1_480px] flex-col gap-3"
          data-test="dashboard-recent"
        >
          <div class="flex items-baseline justify-between gap-3">
            <h2 class="text-lg font-extrabold tracking-tight lg:text-xl">
              {{ t("dashboard.recent") }}
            </h2>
            <RouterLink
              to="/items"
              class="inline-flex items-center text-sm font-semibold text-link pointer-coarse:min-h-11"
              >{{ t("dashboard.seeCatalog") }} →</RouterLink
            >
          </div>
          <AppSpinner v-if="recent.loading" />
          <LoadError
            v-else-if="recent.error"
            :error="recent.error"
            @retry="recent.load"
          />
          <p
            v-else-if="recent.data.length === 0"
            class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card"
          >
            {{ t("dashboard.noItems") }}
          </p>
          <!-- Mobile : rangée de jaquettes qui défile ; plus large : liste. -->
          <ul class="-mr-4 flex gap-3 overflow-x-auto pr-4 pb-2.5 md:hidden">
            <li
              v-for="item in recent.data"
              :key="item.id"
              class="w-24 shrink-0"
            >
              <RouterLink
                :to="`/items/${item.id}`"
                class="flex flex-col gap-1.5 text-ink"
              >
                <ItemCover :item="item" :label="labelOf(item)" :width="96" />
                <span
                  class="line-clamp-2 text-[13px] font-bold leading-tight"
                  >{{ labelOf(item) }}</span
                >
              </RouterLink>
            </li>
          </ul>
          <ul class="hidden flex-col gap-2.5 md:flex">
            <li v-for="item in recent.data" :key="item.id">
              <RouterLink
                :to="`/items/${item.id}`"
                class="flex items-center gap-3.5 rounded-2xl bg-surface py-2.5 pr-4 pl-2.5 text-ink shadow-card"
              >
                <ItemCover :item="item" :label="labelOf(item)" />
                <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    class="font-mono text-[11px] uppercase tracking-wide text-muted"
                    >{{ typeTitle(item.item_type, lang) || "?" }}</span
                  >
                  <span class="truncate text-base font-bold">{{
                    labelOf(item)
                  }}</span>
                </div>
                <span class="shrink-0 text-[13px] text-muted">{{
                  shortDate(item.created_at)
                }}</span>
              </RouterLink>
            </li>
          </ul>
        </section>

        <section
          class="flex min-w-0 flex-[2_1_320px] flex-col gap-3"
          data-test="dashboard-collections"
        >
          <!-- Mes collections -->
          <div class="flex items-baseline justify-between gap-3">
            <h2 class="text-lg font-extrabold tracking-tight lg:text-xl">
              {{ t("dashboard.myCollections") }}
            </h2>
            <RouterLink
              to="/collections"
              class="inline-flex items-center text-sm font-semibold text-link pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >{{ t("dashboard.seeCollections") }} →</RouterLink
            >
          </div>
          <AppSpinner v-if="collections.loading" />
          <LoadError
            v-else-if="collections.error"
            :error="collections.error"
            @retry="collections.load"
          />
          <p
            v-else-if="collections.data.length === 0"
            class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card"
          >
            {{ t("dashboard.noCollections") }}
          </p>
          <ul class="flex flex-col gap-2.5">
            <li v-for="c in collections.data" :key="c.id">
              <RouterLink
                :to="`/collections/${c.id}`"
                class="flex items-center gap-3.5 rounded-2xl bg-surface px-4 py-3 text-ink shadow-card"
              >
                <span
                  class="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-tint text-tint-ink"
                >
                  <NavIcon name="collections" />
                </span>
                <div class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-base font-bold">{{ c.name }}</span>
                  <span class="text-[13px] text-muted">{{
                    typeTitle(c.collection_type, lang)
                  }}</span>
                </div>
                <span class="font-mono text-[13px]">{{ c.item_count }}</span>
              </RouterLink>
            </li>
          </ul>

          <!-- Items par type -->
          <div
            v-if="byType.length"
            class="mt-2 flex flex-col gap-3 rounded-2xl bg-surface px-5 py-4.5 shadow-card"
          >
            <h2
              class="font-mono text-[11px] font-medium uppercase tracking-wider text-muted"
            >
              {{ t("dashboard.itemsByType") }}
            </h2>
            <RouterLink
              v-for="b in shownByType"
              :key="b.id"
              :to="{ path: '/items', query: { item_type_id: b.id } }"
              class="-mx-2 flex flex-col gap-1 rounded-lg px-2 py-1 transition-colors pointer-coarse:py-2 hover:bg-canvas"
            >
              <div class="flex justify-between gap-3 text-sm">
                <span>{{ b.label }}</span>
                <span class="font-mono text-[13px]">{{
                  b.count.toLocaleString(lang)
                }}</span>
                <span class="sr-only">{{ t("dashboard.seeType") }}</span>
              </div>
              <div class="h-1.5 rounded-full bg-soft" aria-hidden="true">
                <div
                  class="h-1.5 rounded-full bg-primary"
                  :style="{ width: `${b.pct}%` }"
                ></div>
              </div>
            </RouterLink>
            <ElButton
              v-if="byType.length > TYPE_LIMIT"
              text
              size="small"
              class="self-start"
              data-test="types-toggle"
              @click="allTypes = !allTypes"
            >
              {{
                allTypes
                  ? t("dashboard.showLess")
                  : t("dashboard.showAllTypes", { n: byType.length })
              }}
            </ElButton>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowReactive } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { collectionApi, itemApi, statsApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { useMetaTypes } from "@/stores/metaTypes";
import { itemLabel, typeTitle } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import ItemCover from "@/components/item/ItemCover.vue";
import NavIcon from "@/components/layout/NavIcon.vue";
import type { Collection, Item, Stats } from "@/api/types";

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
const auth = useAuthStore();
const router = useRouter();
const metaTypes = useMetaTypes();

/** Bloc de la page : chargé et relancé seul, son échec dit à sa place (audit U-027). */
function useBlock<T>(empty: T, fetchData: () => Promise<T>) {
  const block = shallowReactive({
    data: empty,
    error: null as unknown,
    loading: false,
    async load() {
      block.loading = true;
      block.error = null;
      try {
        block.data = await fetchData();
      } catch (e) {
        block.error = e;
      } finally {
        block.loading = false;
      }
    },
  });
  return block;
}

const stats = useBlock<Stats | null>(null, () => statsApi.get());
const recent = useBlock<Item[]>([], async () => {
  const res = await itemApi.list({
    per_page: 5,
    sort: "-created_at",
    listed: true,
  });
  return res.data ?? [];
});
const collections = useBlock<Collection[]>([], async () => {
  const res = await collectionApi.list({ per_page: 5 });
  return res.data ?? [];
});
const loading = ref(true);
const search = ref("");

const today = computed(() =>
  new Date().toLocaleDateString(lang.value, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }),
);

const statTiles = computed(() => {
  const s = stats.data;
  if (!s) return [];
  return [
    { label: t("dashboard.totalItems"), value: s.total_items },
    { label: t("dashboard.totalRelations"), value: s.total_relations },
    { label: t("dashboard.totalCollections"), value: s.total_collections },
    { label: t("dashboard.itemTypes"), value: s.items_by_type?.length ?? 0 },
  ];
});

/** Types montrés d'emblée (les premiers dans l'ordre d'affichage) ; « Tout afficher » pour le reste. */
const TYPE_LIMIT = 10;
const allTypes = ref(false);

/**
 * Répartition par type dans l'ordre d'affichage des types (`display_order`, puis nom : ordre de
 * l'API, réglé par l'admin) ; barres relatives au maximum.
 */
const byType = computed(() => {
  const rows = stats.data?.items_by_type ?? [];
  const max = Math.max(1, ...rows.map((r) => r.count));
  return rows.map((r) => ({
    id: r.type_id,
    label: typeName(r.type_id, r.type_name),
    count: r.count,
    pct: Math.max(2, Math.round((r.count / max) * 100)),
  }));
});
const shownByType = computed(() =>
  allTypes.value ? byType.value : byType.value.slice(0, TYPE_LIMIT),
);

/** Nom affiché d'un ItemType des stats ; repli sur le nom brut tant que les types manquent. */
function typeName(id: string, name: string): string {
  const type = metaTypes.itemTypes.find((it) => it.id === id);
  return type ? typeTitle(type, lang.value) : name;
}

function labelOf(item: Item): string {
  return itemLabel(item, lang.value);
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(lang.value, {
    day: "numeric",
    month: "short",
  });
}

function goSearch() {
  const q = search.value.trim();
  router.push({ path: "/items", query: q ? { search: q } : {} });
}

onMounted(async () => {
  // Méta-types en parallèle : tant qu'ils manquent, les noms bruts s'affichent.
  metaTypes.loadItemTypes().catch((e) => notifyError(e));
  await Promise.all([stats.load(), recent.load(), collections.load()]);
  loading.value = false;
});
</script>
