<template>
  <div class="flex flex-col gap-4">
    <!-- Contestations des masquages (Phase 8, lot 4b ; DSA art. 20) : en attente d'abord. Jamais par le modérateur
         qui a masqué, sauf un admin ; rétablir le contenu le remet en ligne et prévient son auteur. -->
    <ElCheckbox v-model="onlyOpen" data-test="appeals-only-open">{{
      t("appeals.moderation.onlyOpen")
    }}</ElCheckbox>
    <LoadError v-if="loadError" :error="loadError" @retry="load" />
    <AppSpinner v-else-if="loading && appeals.length === 0" />
    <p
      v-else-if="appeals.length === 0"
      class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card"
      data-test="appeals-none"
    >
      {{ t("appeals.moderation.empty") }}
    </p>
    <template v-else>
      <section
        v-for="a in appeals"
        :key="a.id"
        class="flex flex-col gap-2 rounded-2xl bg-surface p-4 shadow-card"
        data-test="appeal"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="font-bold">
            {{ t("appeals.moderation.by", { name: nameOf(a.author) }) }}
          </h3>
          <span class="font-mono text-xs uppercase tracking-wide text-muted">{{
            t(`moderation.kinds.${a.target_kind}`)
          }}</span>
        </div>
        <template v-if="a.hide">
          <p class="text-sm text-muted">
            {{
              t("appeals.moderation.hiddenBy", {
                name: nameOf(a.hide.moderator),
                date: day(a.hide.created_at),
              })
            }}
            ·
            {{
              a.hide.ground
                ? t(`appeals.grounds.${a.hide.ground}`)
                : t("appeals.decision.noGround")
            }}
          </p>
          <p class="whitespace-pre-line">
            <strong>{{
              t("common.colon", { label: t("appeals.decision.reason") })
            }}</strong>
            {{ a.hide.reason }}
          </p>
          <blockquote
            class="whitespace-pre-line rounded-lg bg-soft p-3 text-sm [overflow-wrap:anywhere]"
          >
            {{ a.hide.excerpt }}
          </blockquote>
        </template>
        <h4 class="font-semibold">{{ t("appeals.moderation.message") }}</h4>
        <p class="whitespace-pre-line">{{ a.message }}</p>
        <p
          v-if="a.status !== 'open'"
          class="text-sm"
          data-test="appeal-decided"
        >
          <strong>{{ t(`appeals.moderation.status.${a.status}`) }}</strong> —
          {{ a.decision }}
        </p>
        <p
          v-else-if="ownHide(a)"
          class="text-sm text-muted"
          data-test="appeal-own"
        >
          {{ t("appeals.moderation.own") }}
        </p>
        <form v-else class="flex flex-col gap-2" @submit.prevent="decide(a)">
          <ElRadioGroup
            v-model="drafts[a.id]!.outcome"
            :aria-label="t('appeals.moderation.by', { name: nameOf(a.author) })"
          >
            <ElRadio value="upheld">{{
              t("appeals.moderation.upheld")
            }}</ElRadio>
            <ElRadio value="overturned">{{
              t("appeals.moderation.overturned")
            }}</ElRadio>
          </ElRadioGroup>
          <label :for="`${id}-${a.id}`" class="text-sm text-muted">{{
            t("appeals.moderation.decision")
          }}</label>
          <ElInput
            :id="`${id}-${a.id}`"
            v-model="drafts[a.id]!.decision"
            type="textarea"
            :autosize="{ minRows: 2, maxRows: 8 }"
            maxlength="2000"
          />
          <ElButton
            type="primary"
            native-type="submit"
            class="self-start"
            :loading="saving === a.id"
            :disabled="!drafts[a.id]!.decision.trim()"
            data-test="appeal-save"
            >{{ t("appeals.moderation.save") }}</ElButton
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
        data-test="appeals-pager"
        @current-change="onPage"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, useId, watch, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { appealApi } from "@/api/client";
import type { Appeal, AppealDecision } from "@/api/types";
import { useAnnounce } from "@/composables/useAnnounce";
import { useLang } from "@/composables/useLang";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useNotify } from "@/composables/useNotify";
import { usePagination } from "@/composables/usePagination";
import { useAuthStore } from "@/stores/auth";
import { useNotificationsStore } from "@/stores/notifications";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";

const emit = defineEmits<{ total: [n: number] }>();
const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { announce } = useAnnounce();
const auth = useAuthStore();
const notifications = useNotificationsStore();
const id = useId();

const onlyOpen = ref(true);
/** Décision en cours de saisie, par contestation : créée avant que la page ne s'affiche. */
const drafts = reactive<Record<string, AppealDecision>>({});
const {
  data: appeals,
  total,
  page,
  perPage,
  loading,
  load: fetchPage,
  goToPage,
} = usePagination<Appeal>(async (params) => {
  const res = await appealApi.list({
    ...params,
    status: onlyOpen.value ? "open" : undefined,
  });
  for (const a of res.data ?? [])
    drafts[a.id] ??= { outcome: "upheld", decision: "" };
  return res;
});
useLeaveGuard(
  () => Object.values(drafts).some((d) => d.decision.trim() !== ""),
  () => t("common.leaveGuard.unsent"),
);
const saving = ref<string | null>(null);
const loadError = ref<unknown>(null);

const day = (iso: string) => new Date(iso).toLocaleDateString(lang.value);
const nameOf = (u?: { username: string; display_name?: string }) =>
  u ? (u.display_name ?? u.username) : "?";
/** Le modérateur qui a masqué ne décide pas de la contestation, sauf un admin (le serveur le refuse aussi). */
const ownHide = (a: Appeal) =>
  !auth.isAdmin && a.hide?.moderator?.username === auth.user?.username;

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

async function decide(a: Appeal) {
  saving.value = a.id;
  try {
    const decided = await appealApi.decide(a.id, {
      outcome: drafts[a.id]!.outcome,
      decision: drafts[a.id]!.decision.trim(),
    });
    Object.assign(a, decided);
    drafts[a.id]!.decision = "";
    notifySuccess(t("appeals.moderation.saved"));
    announce(t("appeals.moderation.saved"));
    void notifications.refresh();
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = null;
  }
}
</script>
