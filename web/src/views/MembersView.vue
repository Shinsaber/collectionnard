<template>
  <div class="flex flex-col gap-6">
    <PageHeader :title="t('sharing.members.title')">
      <template #subtitle>
        <p class="text-[15px] text-muted">{{ t("sharing.members.help") }}</p>
      </template>
    </PageHeader>
    <ElTabs v-model="tab">
      <ElTabPane :label="t('friends.title')" name="friends">
        <FriendsPanel />
      </ElTabPane>
      <ElTabPane :label="t('sharing.members.directory')" name="directory" lazy>
        <LoadError v-if="loadError" :error="loadError" @retry="loadDirectory" />
        <AppSpinner
          v-else-if="members.loading.value && members.data.value.length === 0"
        />
        <p
          v-else-if="members.data.value.length === 0"
          class="rounded-2xl bg-surface p-5 text-muted shadow-card"
        >
          {{ t("sharing.members.none") }}
        </p>
        <ul v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="m in members.data.value" :key="m.username">
            <RouterLink
              :to="`/u/${m.username}`"
              class="flex h-full items-center gap-3 rounded-2xl bg-surface p-4 shadow-card hover:shadow-raised"
              data-test="member"
            >
              <UserAvatar :user="m" :size="48" />
              <span class="flex min-w-0 flex-col">
                <span class="truncate font-bold text-ink">{{
                  m.display_name || m.username
                }}</span>
                <span class="truncate font-mono text-xs text-muted"
                  >@{{ m.username }}</span
                >
                <span v-if="m.bio" class="line-clamp-1 text-sm text-muted">{{
                  m.bio
                }}</span>
              </span>
            </RouterLink>
          </li>
        </ul>
        <ElPagination
          class="justify-end"
          hide-on-single-page
          layout="prev, pager, next"
          :total="members.total.value"
          :page-size="members.perPage.value"
          :current-page="members.page.value"
          @current-change="members.goToPage"
        />
      </ElTabPane>
    </ElTabs>
  </div>
</template>

<script setup lang="ts">
// Membres : mes amis (P7-2) et l'annuaire des profils ouverts aux membres ou publics (P4-2). L'onglet suit
// `?tab=` pour qu'un lien ouvre directement l'annuaire ; sa page aussi (audit C-035).
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { memberApi } from "@/api/client";
import { usePagination } from "@/composables/usePagination";
import { useQueryState } from "@/composables/useQueryState";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import FriendsPanel from "@/components/account/FriendsPanel.vue";
import UserAvatar from "@/components/account/UserAvatar.vue";

const { t } = useI18n();
const askedTab = useQueryState("tab", "friends");
const tab = computed({
  get: () => (askedTab.value === "directory" ? "directory" : "friends"),
  set: (v: string) => (askedTab.value = v),
});
const page = useQueryState("page", 1);
const members = usePagination(
  (params: Record<string, unknown>) => memberApi.list(params),
  { page },
);

/** Échec du chargement, montré à la place de la liste (audit U-027). */
const loadError = ref<unknown>(null);

function loadDirectory() {
  loadError.value = null;
  members.load().catch((e) => (loadError.value = e));
}

// L'annuaire se charge à la première ouverture de son onglet, pas sous « Amis » ; après un échec, la suivante
// réessaie.
let directoryLoaded = false;
watch(
  [tab, page],
  ([v, p], [, before]) => {
    if (v !== "directory") return;
    if (directoryLoaded && !loadError.value && p === before) return;
    directoryLoaded = true;
    loadDirectory();
  },
  { immediate: true },
);
</script>
