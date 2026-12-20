<template>
  <article class="mx-auto flex w-full max-w-2xl flex-col gap-5">
    <!-- Suivi d'un signalement par son lien (Phase 8, lot 4 ; DSA art. 16.5) : état et motifs de la décision. -->
    <PageHeader :title="t('notices.status.title')" />
    <ElAlert
      v-if="!token"
      type="error"
      :closable="false"
      show-icon
      :title="t('notices.status.missing')"
    />
    <AppSpinner v-else-if="loading" />
    <ElAlert
      v-else-if="unknown"
      type="info"
      :closable="false"
      show-icon
      :title="t('notices.status.invalid')"
      data-test="notice-unknown"
    />
    <LoadError v-else-if="error" :error="error" @retry="load" />
    <section
      v-else-if="status"
      class="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card"
      data-test="notice-status"
    >
      <p class="font-mono text-xs uppercase tracking-wide text-muted">
        {{ t(`notices.categories.${status.category}`) }}
      </p>
      <p class="text-lg font-bold">
        {{ t(`notices.status.${status.status}`) }}
      </p>
      <p class="text-sm text-muted">
        {{ t("notices.status.received", { date: day(status.created_at) }) }}
        <template v-if="status.decided_at">
          · {{ t("notices.status.decided", { date: day(status.decided_at) }) }}
        </template>
      </p>
      <template v-if="status.decision">
        <h2 class="font-bold">{{ t("notices.status.decision") }}</h2>
        <p class="whitespace-pre-line">{{ status.decision }}</p>
      </template>
    </section>
  </article>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { isAxiosError } from "axios";
import { noticeApi } from "@/api/client";
import type { NoticeStatus } from "@/api/types";
import { useLang } from "@/composables/useLang";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";

const { t } = useI18n();
const { lang } = useLang();
const route = useRoute();
// Jeton dans la chaîne de requête, jamais dans le chemin : le journal de nginx n'écrit pas la requête (audit S-003).
const token = typeof route.query.token === "string" ? route.query.token : "";

const status = ref<NoticeStatus | null>(null);
const loading = ref(true);
const unknown = ref(false);
const error = ref<unknown>(null);

const day = (iso: string) => new Date(iso).toLocaleDateString(lang.value);

async function load() {
  loading.value = true;
  unknown.value = false;
  error.value = null;
  try {
    status.value = await noticeApi.status(token);
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 404) unknown.value = true;
    else error.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  if (token) void load();
});
</script>
