<template>
  <div class="flex flex-col gap-4">
    <PageHeader :title="t('moderation.title')">
      <template #subtitle>
        <p class="text-[15px] text-muted">{{ t("moderation.help") }}</p>
      </template>
    </PageHeader>

    <ElTabs v-model="tab" class="tabs-wrap" data-test="moderation-tabs">
      <ElTabPane
        name="queue"
        :label="`${t('moderation.queue')} · ${queueTotal}`"
      >
        <!-- Rechargée après une décision, la file reste affichée (audit U-032) : le focus passe à la cible suivante. -->
        <LoadError v-if="queueError" :error="queueError" @retry="loadQueue" />
        <AppSpinner v-else-if="loadingQueue && queue.length === 0" />
        <p
          v-else-if="queue.length === 0"
          ref="queueEmpty"
          tabindex="-1"
          class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card outline-none"
          data-test="moderation-empty"
        >
          {{ t("moderation.empty") }}
        </p>
        <div
          v-else
          ref="queueList"
          class="relative flex flex-col gap-5"
          :aria-busy="loadingQueue"
          data-test="moderation-queue"
        >
          <ModerationTargetCard
            v-for="q in queue"
            :key="q.target_id"
            tabindex="-1"
            :entry="q"
            @act="act"
            @history="openHistory"
          />
          <ElPagination
            class="justify-end"
            hide-on-single-page
            layout="prev, pager, next"
            :total="queueTotal"
            :page-size="PER_PAGE"
            :current-page="queuePage"
            @current-change="(p: number) => ((queuePage = p), loadQueue())"
          />
        </div>
      </ElTabPane>

      <ElTabPane
        name="articles"
        :label="`${t('moderation.pendingArticles')} · ${pendingTotal}`"
      >
        <PendingArticles @total="(n: number) => (pendingTotal = n)" />
      </ElTabPane>

      <ElTabPane
        name="notices"
        :label="`${t('notices.moderation.tab')} · ${noticesTotal}`"
      >
        <PublicNotices @total="(n: number) => (noticesTotal = n)" />
      </ElTabPane>

      <ElTabPane
        name="appeals"
        :label="`${t('appeals.moderation.tab')} · ${appealsTotal}`"
      >
        <AppealsPanel @total="(n: number) => (appealsTotal = n)" />
      </ElTabPane>

      <ElTabPane name="log" :label="t('moderation.log')" lazy>
        <LoadError v-if="logError" :error="logError" @retry="loadLog" />
        <ModerationLog
          v-else
          :entries="log"
          :total="logTotal"
          :page="logPage"
          :per-page="PER_PAGE"
          :loading="loadingLog"
          @page="(p: number) => ((logPage = p), loadLog())"
          @act="act"
          @history="openHistory"
        />
      </ElTabPane>
    </ElTabs>

    <ModerationHistoryDialog ref="historyDialog" />
  </div>
</template>

<script setup lang="ts">
// Modération des avis (I-1), pour les admins et les modérateurs : file des contenus signalés, journal de
// toutes les actions, historique d'un membre. Aucune sanction automatique : les récapitulatifs éclairent la
// décision. La carte d'une cible, le journal, l'historique et les articles à valider sont dans
// `components/moderation/` ; la vue charge la file et le journal, et prend les décisions.
import { nextTick, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { focusItem } from "@/lib/focus";
import { moderationApi } from "@/api/client";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useReasonPrompt } from "@/composables/useReasonPrompt";
import { useQueryState } from "@/composables/useQueryState";
import { useNotificationsStore } from "@/stores/notifications";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import ModerationHistoryDialog from "@/components/moderation/ModerationHistoryDialog.vue";
import ModerationLog from "@/components/moderation/ModerationLog.vue";
import ModerationTargetCard from "@/components/moderation/ModerationTargetCard.vue";
import PendingArticles from "@/components/moderation/PendingArticles.vue";
import PublicNotices from "@/components/moderation/PublicNotices.vue";
import AppealsPanel from "@/components/moderation/AppealsPanel.vue";
import type {
  ModerationAction,
  ModerationKind,
} from "@/components/moderation/kinds";
import type {
  ModerationGround,
  ModerationItem,
  ModerationLogEntry,
} from "@/api/types";

const PER_PAGE = 20;

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const { askHide } = useReasonPrompt();
const notifications = useNotificationsStore();

// Onglet et pages dans l'URL : le modérateur qui ouvre une fiche y revient au même endroit (audit U-029).
const tab = useQueryState<"queue" | "articles" | "notices" | "appeals" | "log">(
  "tab",
  "queue",
);
const queue = ref<ModerationItem[]>([]);
const queueTotal = ref(0);
const queuePage = useQueryState("page", 1);
const loadingQueue = ref(true);
/** Échecs de chargement de la file et du journal, montrés à leur place (audit U-027). */
const queueError = ref<unknown>(null);
const logError = ref<unknown>(null);
const log = ref<ModerationLogEntry[]>([]);
const logTotal = ref(0);
const logPage = useQueryState("lpage", 1);
const loadingLog = ref(true);
const historyDialog = ref<InstanceType<typeof ModerationHistoryDialog> | null>(
  null,
);
const queueList = ref<HTMLElement | null>(null);
const queueEmpty = ref<HTMLElement | null>(null);

async function loadQueue() {
  loadingQueue.value = true;
  queueError.value = null;
  try {
    const res = await moderationApi.queue({
      page: queuePage.value,
      per_page: PER_PAGE,
    });
    // Dernière cible de la page traitée : la page précédente, comme PendingArticles.
    if (res.data.length === 0 && queuePage.value > 1) {
      queuePage.value--;
      await loadQueue();
      return;
    }
    queue.value = res.data;
    queueTotal.value = res.total;
  } catch (e) {
    queueError.value = e;
  } finally {
    loadingQueue.value = false;
  }
}

async function loadLog() {
  loadingLog.value = true;
  logError.value = null;
  try {
    const res = await moderationApi.log({
      page: logPage.value,
      per_page: PER_PAGE,
    });
    log.value = res.data;
    logTotal.value = res.total;
  } catch (e) {
    logError.value = e;
  } finally {
    loadingLog.value = false;
  }
}

function openHistory(userId: string) {
  historyDialog.value?.open(userId);
}

/** Articles en attente : chargés et paginés par `PendingArticles`, qui remonte leur nombre pour l'onglet. */
const pendingTotal = ref(0);
/** Signalements de visiteurs en attente (Phase 8, lot 4). */
const noticesTotal = ref(0);
/** Contestations de masquage en attente (Phase 8, lot 4b). */
const appealsTotal = ref(0);

/** Masquer demande un motif, montré à l'auteur ; classer et rétablir se confirment. */
async function act(
  kind: ModerationKind,
  targetId: string,
  action: ModerationAction,
) {
  let reason = "";
  let ground: ModerationGround | undefined;
  if (action === "hide") {
    // Fondement (Phase 8, lot 4b) : « illicite » proposé d'abord quand un signalement le dit.
    const reported = queue.value.find((q) => q.target_id === targetId);
    const given = await askHide({
      message: t("moderation.reasonPrompt"),
      action: t("moderation.hide"),
      ground: reported?.reports.some((r) => r.reason === "illegal")
        ? "illegal"
        : "terms",
    });
    if (given === null) return;
    ({ reason, ground } = given);
  } else {
    const ok = await confirm({
      message: t(`moderation.confirm.${action}`),
      confirmText: t(`moderation.${action}`),
    });
    if (!ok) return;
  }
  const index = queue.value.findIndex((q) => q.target_id === targetId);
  try {
    await moderationApi.act(kind, targetId, action, reason, ground);
    notifySuccess(t(`moderation.done.${action}`));
    await Promise.all([loadQueue(), tab.value === "log" ? loadLog() : null]);
    notifications.refresh().catch(() => undefined);
    // Décision prise depuis la file : la cible suivante prend la place, et le focus.
    if (index >= 0) {
      await nextTick();
      focusItem(
        queueList.value?.querySelectorAll<HTMLElement>(
          '[data-test="moderation-item"]',
        ) ?? [],
        index,
        queueEmpty.value,
      );
    }
  } catch (e) {
    notifyError(e);
  }
}

onMounted(() => {
  loadQueue();
  if (tab.value === "log") loadLog();
});
watch(tab, (v) => {
  if (v === "log") loadLog();
});
</script>
