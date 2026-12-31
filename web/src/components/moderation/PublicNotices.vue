<template>
  <div class="flex flex-col gap-4">
    <!-- Signalements de visiteurs (Phase 8, lot 4 ; DSA art. 16) : en attente d'abord ; la décision et ses motifs
         sont lus par le notifiant. Le contenu se retire avec les outils des autres onglets. -->
    <ElCheckbox v-model="onlyOpen" data-test="notices-only-open">{{
      t("notices.moderation.onlyOpen")
    }}</ElCheckbox>
    <LoadError v-if="loadError" :error="loadError" @retry="load" />
    <AppSpinner v-else-if="loading && notices.length === 0" />
    <p
      v-else-if="notices.length === 0"
      class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card"
      data-test="notices-none"
    >
      {{ t("notices.moderation.empty") }}
    </p>
    <template v-else>
      <section
        v-for="n in notices"
        :key="n.id"
        class="flex flex-col gap-2 rounded-2xl bg-surface p-4 shadow-card"
        data-test="notice"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="font-bold">{{ t(`notices.categories.${n.category}`) }}</h3>
          <span class="font-mono text-xs uppercase tracking-wide text-muted">{{
            t("notices.moderation.received", { date: day(n.created_at) })
          }}</span>
        </div>
        <TextLink
          :href="n.url"
          target="_blank"
          rel="noopener noreferrer"
          underline
          class="[overflow-wrap:anywhere]"
          >{{
            t("common.labelled", {
              label: t("notices.moderation.openPage"),
              value: n.url,
            })
          }}</TextLink
        >
        <p class="whitespace-pre-line">{{ n.explanation }}</p>
        <p class="text-sm text-muted">
          {{
            n.name
              ? `${n.name} · ${n.email}`
              : t("notices.moderation.anonymous")
          }}
        </p>
        <p
          v-if="n.status !== 'open'"
          class="text-sm"
          data-test="notice-decided"
        >
          <strong>{{ t(`notices.moderation.${n.status}`) }}</strong> —
          {{ n.decision }}
        </p>
        <form v-else class="flex flex-col gap-2" @submit.prevent="decide(n)">
          <ElRadioGroup
            v-model="drafts[n.id]!.status"
            :aria-label="t(`notices.categories.${n.category}`)"
          >
            <ElRadio value="actioned">{{
              t("notices.moderation.actioned")
            }}</ElRadio>
            <ElRadio value="dismissed">{{
              t("notices.moderation.dismissed")
            }}</ElRadio>
          </ElRadioGroup>
          <label :for="`${id}-${n.id}`" class="text-sm text-muted">{{
            t("notices.moderation.decision")
          }}</label>
          <ElInput
            :id="`${id}-${n.id}`"
            v-model="drafts[n.id]!.decision"
            type="textarea"
            :autosize="{ minRows: 2, maxRows: 8 }"
            maxlength="2000"
          />
          <ElButton
            type="primary"
            native-type="submit"
            class="self-start"
            :loading="saving === n.id"
            :disabled="!drafts[n.id]!.decision.trim()"
            data-test="notice-save"
            >{{ t("notices.moderation.save") }}</ElButton
          >
        </form>
      </section>
      <ElPagination
        class="justify-end"
        hide-on-single-page
        layout="prev, pager, next"
        :total="total"
        :page-size="perPage"
        :current-page="page"
        data-test="notices-pager"
        @current-change="onPage"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import TextLink from "@/components/common/TextLink.vue";
import { noticeApi } from "@/api/client";
import type { Notice, NoticeDecision } from "@/api/types";
import { useAnnounce } from "@/composables/useAnnounce";
import { useLang } from "@/composables/useLang";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useNotify } from "@/composables/useNotify";
import { usePagination } from "@/composables/usePagination";
import { useNotificationsStore } from "@/stores/notifications";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";

const emit = defineEmits<{ total: [n: number] }>();
const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { announce } = useAnnounce();
const notifications = useNotificationsStore();
const id = useId();

const onlyOpen = ref(true);
/** Décision en cours de saisie, par signalement : créée avant que la page ne s'affiche. */
const drafts = reactive<Record<string, NoticeDecision>>({});
const {
  data: notices,
  total,
  page,
  perPage,
  loading,
  load: fetchPage,
  goToPage,
} = usePagination<Notice>(async (params) => {
  const res = await noticeApi.list({
    ...params,
    status: onlyOpen.value ? "open" : undefined,
  });
  for (const n of res.data ?? [])
    drafts[n.id] ??= { status: "actioned", decision: "" };
  return res;
});
useLeaveGuard(
  () => Object.values(drafts).some((d) => d.decision.trim() !== ""),
  () => t("common.leaveGuard.unsent"),
);
const saving = ref<string | null>(null);
const loadError = ref<unknown>(null);

const day = (iso: string) => new Date(iso).toLocaleDateString(lang.value);

async function load() {
  loadError.value = null;
  try {
    await fetchPage();
    emit("total", total.value);
  } catch (e) {
    loadError.value = e;
  }
}
onMounted(load);
watch(onlyOpen, () => {
  goToPage(1);
  void load();
});

function onPage(p: number) {
  goToPage(p);
  void load();
}

async function decide(n: Notice) {
  saving.value = n.id;
  try {
    const decided = await noticeApi.decide(n.id, {
      status: drafts[n.id]!.status,
      decision: drafts[n.id]!.decision.trim(),
    });
    Object.assign(n, decided);
    drafts[n.id]!.decision = "";
    notifySuccess(t("notices.moderation.saved"));
    announce(t("notices.moderation.saved"));
    void notifications.refresh();
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = null;
  }
}
</script>
