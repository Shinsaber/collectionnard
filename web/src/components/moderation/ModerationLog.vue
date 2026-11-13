<template>
  <AppSpinner v-if="loading" />
  <ul v-else class="flex flex-col gap-2" data-test="moderation-log">
    <li
      v-for="e in entries"
      :key="e.id"
      class="flex flex-col gap-1 rounded-2xl bg-surface p-3 text-sm shadow-card"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-bold">{{ t(`moderation.actions.${e.action}`) }}</span>
        <span class="text-muted">{{
          t(`moderation.kinds.${kindOf(e.target_kind)}`)
        }}</span>
        <span class="text-muted">{{
          t("moderation.by", { name: e.moderator?.username ?? "?" })
        }}</span>
        <span class="text-muted">·</span>
        <button
          v-if="e.author_id"
          type="button"
          class="text-link"
          @click="emit('history', e.author_id)"
        >
          {{ e.target_author?.username }}
        </button>
        <span class="ml-auto font-mono text-[11px] text-muted">{{
          new Date(e.created_at).toLocaleString(lang, {
            dateStyle: "short",
            timeStyle: "short",
          })
        }}</span>
        <ElButton
          v-if="e.action === 'hide' && e.still_hidden"
          size="small"
          data-test="moderation-restore"
          @click="emit('act', kindOf(e.target_kind), e.target_id, 'restore')"
          >{{ t("moderation.restore") }}</ElButton
        >
      </div>
      <p v-if="e.reason" class="text-muted">« {{ e.reason }} »</p>
      <p v-if="e.excerpt" class="line-clamp-3 border-l-2 border-line pl-2">
        {{ e.excerpt }}
      </p>
    </li>
  </ul>
  <ElPagination
    class="mt-3 justify-end"
    hide-on-single-page
    layout="prev, pager, next"
    :total="total"
    :page-size="perPage"
    :current-page="page"
    @current-change="(p: number) => emit('page', p)"
  />
</template>

<script setup lang="ts">
// Onglet « Journal » de la page Modération (I-1) : toutes les décisions, de tous les modérateurs, page par page.
// La vue charge les pages, parce qu'un rétablissement recharge aussi la file ; le journal remonte la page demandée,
// le rétablissement d'un contenu encore masqué (`act`) et le membre dont l'historique est demandé (`history`).
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import AppSpinner from "@/components/common/AppSpinner.vue";
import { kindOf, type ModerationKind } from "./kinds";
import type { ModerationLogEntry } from "@/api/types";

defineProps<{
  entries: ModerationLogEntry[];
  total: number;
  page: number;
  perPage: number;
  loading: boolean;
}>();
const emit = defineEmits<{
  act: [kind: ModerationKind, targetId: string, action: "restore"];
  history: [userId: string];
  page: [page: number];
}>();

const { t } = useI18n();
const { lang } = useLang();
</script>
