<template>
  <section
    class="flex flex-col gap-3 rounded-2xl bg-bar p-4"
    data-test="moderation-item"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <RouterLink
        v-if="entry.item"
        :to="`/items/${entry.item.id}`"
        class="font-bold text-link"
        >{{ itemLabel(entry.item, lang) }}</RouterLink
      >
      <button
        v-if="entry.author_id"
        type="button"
        class="rounded-full bg-tint px-3 py-1 text-xs font-semibold text-tint-ink"
        data-test="author-recap"
        @click="emit('history', entry.author_id)"
      >
        {{
          t(
            "moderation.recap",
            {
              recent: entry.author_recap.hidden_90d,
              total: entry.author_recap.hidden_total,
            },
            entry.author_recap.hidden_90d,
          )
        }}
      </button>
    </div>
    <!-- Profil signalé (Phase 8, lot 4c) : ce que ses lecteurs en voient ; le masquer met ces champs à l'écart. -->
    <div
      v-if="entry.profile"
      class="flex items-start gap-3 rounded-2xl bg-surface p-4 shadow-card"
      data-test="moderation-profile"
    >
      <UserAvatar :user="entry.profile" :size="48" />
      <div class="flex min-w-0 flex-col gap-1">
        <RouterLink
          :to="`/u/${entry.profile.username}`"
          class="font-bold text-link [overflow-wrap:anywhere]"
          >{{
            entry.profile.display_name || entry.profile.username
          }}</RouterLink
        >
        <span class="font-mono text-xs text-muted"
          >@{{ entry.profile.username }}</span
        >
        <p v-if="entry.profile.bio" class="whitespace-pre-line text-sm">
          {{ entry.profile.bio }}
        </p>
      </div>
    </div>
    <div
      v-if="entry.comment"
      class="flex flex-col gap-1 rounded-2xl bg-surface p-4 shadow-card"
      data-test="moderation-comment"
    >
      <span class="text-[13px] text-muted">
        {{
          t("moderation.commentBy", {
            name: entry.comment.author?.username ?? "?",
          })
        }}
      </span>
      <p class="whitespace-pre-line">{{ entry.comment.body }}</p>
    </div>
    <p
      v-if="entry.comment && (entry.review || entry.article)"
      class="text-xs font-semibold text-muted"
    >
      {{
        t(
          entry.article
            ? "moderation.inThreadOfArticle"
            : "moderation.inThreadOf",
        )
      }}
    </p>
    <div
      v-if="entry.article"
      class="flex flex-col gap-1 rounded-2xl bg-surface p-4 shadow-card"
      data-test="moderation-article"
    >
      <span class="font-bold">{{ entry.article.title }}</span>
      <a
        :href="entry.article.url"
        target="_blank"
        rel="nofollow ugc noopener noreferrer"
        class="break-all font-mono text-xs text-link"
        >{{ entry.article.url }}</a
      >
      <p v-if="entry.article.message" class="whitespace-pre-line text-sm">
        {{ entry.article.message }}
      </p>
      <span class="text-[13px] text-muted">{{
        t("moderation.by", { name: entry.article.author?.username ?? "?" })
      }}</span>
    </div>
    <ReviewCard
      v-else-if="entry.review"
      :review="entry.review"
      :schema="entry.review_type?.attributes_schema"
    >
      <template #heading>
        <span class="font-bold">{{
          entry.review.author?.display_name ||
          entry.review.author?.username ||
          "?"
        }}</span>
        <span
          class="rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-tint-ink"
          >{{ t(`reviews.visibility.${entry.review.visibility}`) }}</span
        >
      </template>
    </ReviewCard>
    <p v-if="!present" class="text-sm text-muted">
      {{ t("moderation.gone") }}
    </p>

    <ul class="flex flex-col gap-2" data-test="moderation-reports">
      <li
        v-for="r in entry.reports"
        :key="r.id"
        class="flex flex-col gap-0.5 rounded-xl bg-surface px-3 py-2 text-sm"
      >
        <span>
          <strong>{{ t(`reviews.report.reasons.${r.reason}`) }}</strong>
          ·
          <!-- Le nom du signaleur, et ce que fait le bouton : ouvrir son historique (audit U-048). -->
          <button
            type="button"
            class="text-link"
            :aria-label="
              t('moderation.openHistory', {
                name: r.reporter?.display_name || r.reporter?.username,
              })
            "
            @click="emit('history', r.reporter_id)"
          >
            {{ r.reporter?.display_name || r.reporter?.username }}
          </button>
          <span
            v-if="r.reporter_dismissed > 0"
            class="ml-1 text-xs text-muted"
            >{{ t("moderation.reporterDismissed", r.reporter_dismissed) }}</span
          >
        </span>
        <span v-if="r.details" class="text-muted">{{ r.details }}</span>
      </li>
    </ul>

    <div v-if="present" class="flex flex-wrap justify-end gap-2">
      <ElButton data-test="moderation-dismiss" @click="decide('dismiss')">{{
        t("moderation.dismiss")
      }}</ElButton>
      <ElButton
        type="danger"
        data-test="moderation-hide"
        @click="decide('hide')"
        >{{ t("moderation.hide") }}</ElButton
      >
    </div>
  </section>
</template>

<script setup lang="ts">
// Une cible de la file de modération (I-1) : avis, commentaire ou article signalé, le contenu de son fil, ses
// signalements et les décisions. La carte ne décide rien : elle remonte la décision (`act`) et le membre dont
// l'historique est demandé (`history`) à la vue, qui confirme ou demande le motif.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { itemLabel } from "@/lib/schema";
import ReviewCard from "@/components/review/ReviewCard.vue";
import UserAvatar from "@/components/account/UserAvatar.vue";
import { kindOf, type ModerationKind } from "./kinds";
import type { ModerationItem } from "@/api/types";

const props = defineProps<{ entry: ModerationItem }>();
const emit = defineEmits<{
  act: [kind: ModerationKind, targetId: string, action: "hide" | "dismiss"];
  history: [userId: string];
}>();

const { t } = useI18n();
const { lang } = useLang();

/** Le contenu signalé existe encore : supprimé, il n'y a plus rien à décider (le fil d'un commentaire peut rester). */
const present = computed(() => {
  const e = props.entry;
  if (e.target_kind === "comment") return !!e.comment;
  if (e.target_kind === "article") return !!e.article;
  if (e.target_kind === "profile") return !!e.profile;
  return !!e.review;
});

function decide(action: "hide" | "dismiss") {
  emit("act", kindOf(props.entry.target_kind), props.entry.target_id, action);
}
</script>
