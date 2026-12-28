<template>
  <ElDialog
    v-model="shown"
    :title="
      history ? t('moderation.historyOf', { name: history.user.username }) : ''
    "
    width="min(640px, 94vw)"
    append-to-body
  >
    <div
      v-if="history"
      class="flex flex-col gap-3 text-sm"
      data-test="moderation-history"
    >
      <p>
        {{
          t(
            "moderation.recap",
            {
              recent: history.recap.hidden_90d,
              total: history.recap.hidden_total,
            },
            history.recap.hidden_90d,
          )
        }}
        ·
        {{
          t("moderation.reporterDismissed", history.recap.dismissed_reports_90d)
        }}
      </p>
      <p v-if="history.entries.length === 0" class="text-muted">
        {{ t("moderation.noHistory") }}
      </p>
      <ul class="flex flex-col gap-1.5">
        <li
          v-for="e in history.entries"
          :key="e.id"
          class="rounded-lg bg-soft px-3 py-2"
        >
          <strong>{{ t(`moderation.actions.${e.action}`) }}</strong>
          <span class="text-muted">
            · {{ new Date(e.created_at).toLocaleDateString(lang) }}
            <template v-if="e.reason"> · « {{ e.reason }} »</template></span
          >
          <p v-if="e.excerpt" class="mt-1 line-clamp-2">{{ e.excerpt }}</p>
        </li>
      </ul>
      <template v-if="history.dismissed_reports.length > 0">
        <h3 class="font-bold">{{ t("moderation.dismissedReports") }}</h3>
        <ul class="flex flex-col gap-1">
          <li
            v-for="r in history.dismissed_reports"
            :key="r.id"
            class="text-muted"
          >
            {{ t(`reviews.report.reasons.${r.reason}`) }} ·
            {{ new Date(r.created_at).toLocaleDateString(lang) }}
          </li>
        </ul>
      </template>
    </div>
  </ElDialog>
</template>

<script setup lang="ts">
// Historique d'un membre pour la modération (I-1) : récapitulatif, décisions passées sur ses contenus, ses
// signalements classés sans suite. Ouvert par `open(userId)` depuis l'auteur d'une cible, un signaleur ou une ligne
// du journal ; il ne s'ouvre pas si l'historique ne se charge pas.
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { moderationApi } from "@/api/client";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import type { ModerationHistory } from "@/api/types";

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();

const history = ref<ModerationHistory | null>(null);
const shown = ref(false);

async function open(userId: string) {
  try {
    history.value = await moderationApi.history(userId);
    shown.value = true;
  } catch (e) {
    notifyError(e);
  }
}

defineExpose({ open });
</script>
