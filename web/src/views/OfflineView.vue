<template>
  <div class="max-w-4xl">
    <PageHeader :title="t('offline.title')" :meta="state">
      <template #subtitle>
        <p class="text-[15px] text-muted">
          {{ t("offline.subtitle") }} ·
          {{
            snapshot
              ? t("offline.dataOf", { date: generatedAt })
              : t("offline.never")
          }}
        </p>
      </template>
      <template v-if="asked || !offline.reachable" #actions>
        <ElButton
          :loading="offline.syncing || retrying"
          data-test="sync"
          @click="syncNow"
        >
          <i
            v-if="!offline.syncing && !retrying"
            class="pi pi-refresh mr-2"
            aria-hidden="true"
          ></i>
          {{ offline.reachable ? t("offline.sync") : t("offline.retry") }}
        </ElButton>
      </template>
    </PageHeader>

    <!-- Copie pas encore demandée : le réglage du compte prend la place de la copie (audit C-029). -->
    <OfflineCopyCard v-if="auth.user && !asked" />
    <p
      v-else-if="!snapshot"
      class="rounded-2xl bg-surface px-6 py-10 text-center text-muted shadow-card"
    >
      {{ t("offline.noCopy") }}
    </p>

    <template v-else>
      <div class="mb-3 flex gap-2">
        <ElInput
          v-model="query"
          size="large"
          clearable
          :placeholder="t('offline.search')"
          :aria-label="t('offline.searchLabel')"
        >
          <template #prefix
            ><i class="pi pi-search" aria-hidden="true"></i
          ></template>
        </ElInput>
        <!-- Scanner (lot M2) : le lecteur et son wasm sont précachés, donc disponibles sans réseau. -->
        <ScanButton size="large" @detected="(code) => (query = code)" />
      </div>

      <!-- Filtre par collection : pastilles qui défilent sur mobile -->
      <div
        class="mb-4 flex gap-2 overflow-x-auto pb-1"
        role="group"
        :aria-label="t('offline.collectionFilter')"
      >
        <button
          v-for="c in filters"
          :key="c.id ?? 'all'"
          type="button"
          class="shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold pointer-coarse:min-h-11 pointer-coarse:px-4"
          :class="
            collectionId === c.id
              ? 'bg-primary text-primary-ink'
              : 'bg-surface text-ink shadow-card'
          "
          :aria-pressed="collectionId === c.id"
          @click="collectionId = c.id"
        >
          {{ c.name }}
          <span class="ml-1 font-mono text-[11px] opacity-70">{{
            c.count
          }}</span>
        </button>
      </div>

      <p class="mb-2 px-1 font-mono text-[11px] uppercase text-muted">
        {{ t("offline.results", results.length) }}
      </p>
      <ul
        v-if="results.length"
        class="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card"
      >
        <OfflineItemRow
          v-for="row in shown"
          :key="row.item.id"
          :row="row"
          :linkable="offline.reachable"
        >
          <template #cover>
            <OfflineCover
              :url="coverOf(row)"
              :label="row.label"
              :online="offline.reachable"
            />
          </template>
        </OfflineItemRow>
      </ul>
      <p v-else class="px-1 text-sm text-muted">{{ t("offline.empty") }}</p>
      <p
        v-if="results.length > shown.length"
        class="mt-3 px-1 text-sm text-muted"
      >
        {{ t("offline.more", { n: results.length - shown.length }) }}
      </p>
    </template>

    <template v-if="asked">
      <OfflineCoversSettings />
      <OfflineCopyCard v-if="offline.reachable" class="mt-6" />
    </template>
  </div>
</template>

<script setup lang="ts">
// Consultation hors ligne (lot E5c) : la copie locale des collections (store « offline »),
// en lecture seule, avec recherche (titre, numéro, ISBN…) et filtre par collection.
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { useAuthStore } from "@/stores/auth";
import { useOfflineStore } from "@/stores/offline";
import { buildRows, searchRows } from "@/lib/offlineSearch";
import ScanButton from "@/components/common/ScanButton.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import OfflineItemRow from "@/components/offline/OfflineItemRow.vue";
import OfflineCover from "@/components/offline/OfflineCover.vue";
import OfflineCopyCard from "@/components/offline/OfflineCopyCard.vue";
import OfflineCoversSettings from "@/components/offline/OfflineCoversSettings.vue";
import { coverThumb } from "@/lib/offlineCovers";
import type { Schema } from "@/lib/schema";
import type { OfflineRow } from "@/lib/offlineSearch";

/** Au-delà, la liste demande d'affiner la recherche (rendu fluide sur mobile). */
const MAX_SHOWN = 100;

const { t } = useI18n();
const { lang } = useLang();
const auth = useAuthStore();
const offline = useOfflineStore();
const { notifyError } = useNotify();
const query = ref("");
const collectionId = ref<string | null>(null);

const snapshot = computed(() => offline.snapshot);
const rows = computed(() =>
  snapshot.value ? buildRows(snapshot.value, lang.value) : [],
);
const results = computed(() =>
  searchRows(rows.value, query.value, collectionId.value),
);
const shown = computed(() => results.value.slice(0, MAX_SHOWN));

const filters = computed(() => [
  {
    id: null,
    name: t("offline.allCollections"),
    count: rows.value.length,
  },
  ...(snapshot.value?.collections ?? []).map((c) => ({
    id: c.id as string | null,
    name: c.name,
    count: rows.value.filter((r) =>
      r.entries.some((e) => e.collection.id === c.id),
    ).length,
  })),
]);

const generatedAt = computed(() =>
  snapshot.value
    ? new Date(snapshot.value.generated_at).toLocaleString(lang.value, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "",
);
const state = computed(() =>
  offline.reachable ? t("offline.onlineNow") : t("offline.offlineNow"),
);

function coverOf(row: OfflineRow): string {
  return coverThumb(
    row.item.item_type?.attributes_schema as Schema | undefined,
    row.item.attributes,
  );
}

/** Le membre a demandé la copie (réglage du compte). */
const asked = computed(() => !!auth.user?.offline_copy);
const retrying = ref(false);

async function syncNow() {
  retrying.value = true;
  try {
    // Serveur injoignable à l'ouverture : relire le compte dit s'il répond, et si la copie est demandée.
    if (!offline.reachable) await auth.fetchMe();
    if (asked.value) await offline.sync(true);
  } catch (e) {
    notifyError(e);
  } finally {
    retrying.value = false;
  }
}
</script>
