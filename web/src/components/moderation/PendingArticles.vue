<template>
  <AppSpinner v-if="loading && articles.length === 0" />
  <LoadError v-else-if="error" :error="error" @retry="load" />
  <p
    v-else-if="articles.length === 0"
    ref="empty"
    tabindex="-1"
    class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card outline-none"
    data-test="pending-articles-none"
  >
    {{ t("moderation.noPendingArticles") }}
  </p>
  <div v-else ref="list" class="flex flex-col gap-4">
    <section
      v-for="a in articles"
      :key="a.id"
      tabindex="-1"
      class="flex flex-col gap-2 rounded-2xl bg-bar p-4 outline-none"
      data-test="pending-article"
    >
      <TextLink v-if="a.item" :to="`/items/${a.item_id}`" class="font-bold">{{
        itemLabel(a.item, lang)
      }}</TextLink>
      <div class="flex flex-col gap-1 rounded-2xl bg-surface p-4 shadow-card">
        <span class="font-bold">{{ a.title }}</span>
        <TextLink
          :href="a.url"
          target="_blank"
          rel="nofollow ugc noopener noreferrer"
          class="break-all font-mono text-xs"
          >{{ a.url }}</TextLink
        >
        <p v-if="a.message" class="whitespace-pre-line text-sm">
          {{ a.message }}
        </p>
        <span class="text-[13px] text-muted">{{
          t("moderation.by", { name: a.author?.username ?? "?" })
        }}</span>
      </div>
      <div class="flex flex-wrap justify-end gap-2">
        <ElButton
          type="danger"
          plain
          data-test="article-reject"
          @click="review(a.id, false)"
          >{{ t("moderation.reject") }}</ElButton
        >
        <ElButton
          type="primary"
          data-test="article-publish"
          @click="review(a.id, true)"
          >{{ t("moderation.publish") }}</ElButton
        >
      </div>
    </section>
    <ElPagination
      class="justify-end"
      hide-on-single-page
      layout="prev, pager, next"
      :total="total"
      :page-size="perPage"
      :current-page="page"
      data-test="pending-articles-pager"
      @current-change="onPage"
    />
  </div>
</template>

<script setup lang="ts">
import TextLink from "@/components/common/TextLink.vue";
// Articles en attente de validation (I-3), contenu de l'onglet « Articles à valider » de la page Modération :
// publier se confirme, refuser demande un motif montré à l'auteur. La liste est paginée (audit Q-020) ; `total`
// remonte à la vue, qui l'affiche dans le libellé de l'onglet.
import { nextTick, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { focusItem } from "@/lib/focus";
import { moderationApi } from "@/api/client";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLang } from "@/composables/useLang";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import { usePagination } from "@/composables/usePagination";
import { useReasonPrompt } from "@/composables/useReasonPrompt";
import { useNotificationsStore } from "@/stores/notifications";
import { itemLabel } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import type { Article } from "@/api/types";

const emit = defineEmits<{ total: [n: number] }>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const { askReason } = useReasonPrompt();
const notifications = useNotificationsStore();
const list = ref<HTMLElement | null>(null);
const empty = ref<HTMLElement | null>(null);
const {
  data: articles,
  total,
  page,
  perPage,
  load: fetchPage,
  goToPage,
} = usePagination<Article>((params) => moderationApi.pendingArticles(params));

const { loading, error, load } = useLoad(async () => {
  await fetchPage();
  // Dernier article de la page décidé : on revient à la précédente.
  if (articles.value.length === 0 && page.value > 1) {
    goToPage(page.value - 1);
    await fetchPage();
  }
  emit("total", total.value);
});

function onPage(p: number) {
  goToPage(p);
  load();
}

/** Publier se confirme ; refuser demande un motif, montré à l'auteur. */
async function review(id: string, publish: boolean) {
  let reason = "";
  if (publish) {
    const ok = await confirm({
      message: t("moderation.confirm.publish"),
      confirmText: t("moderation.publish"),
    });
    if (!ok) return;
  } else {
    const given = await askReason({
      message: t("moderation.rejectPrompt"),
      action: t("moderation.reject"),
    });
    if (given === null) return;
    reason = given;
  }
  const index = articles.value.findIndex((a) => a.id === id);
  try {
    await moderationApi.reviewArticle(id, publish, reason);
    notifySuccess(
      t(publish ? "moderation.done.publish" : "moderation.done.reject"),
    );
    await load();
    // L'article suivant prend la place de celui décidé, et le focus (audit U-032).
    await nextTick();
    focusItem(
      list.value?.querySelectorAll<HTMLElement>(
        '[data-test="pending-article"]',
      ) ?? [],
      index,
      empty.value,
    );
    notifications.refresh().catch(() => undefined);
  } catch (e) {
    notifyError(e);
  }
}

onMounted(load);
</script>
