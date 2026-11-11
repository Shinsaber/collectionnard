<template>
  <AppSpinner v-if="loading && articles.length === 0" />
  <p
    v-else-if="articles.length === 0"
    class="rounded-2xl bg-surface p-5 text-sm text-muted shadow-card"
    data-test="pending-articles-none"
  >
    {{ t("moderation.noPendingArticles") }}
  </p>
  <div v-else class="flex flex-col gap-4">
    <section
      v-for="a in articles"
      :key="a.id"
      class="flex flex-col gap-2 rounded-2xl bg-bar p-4"
      data-test="pending-article"
    >
      <RouterLink
        v-if="a.item"
        :to="`/items/${a.item_id}`"
        class="font-bold text-link"
        >{{ itemLabel(a.item, lang) }}</RouterLink
      >
      <div class="flex flex-col gap-1 rounded-2xl bg-surface p-4 shadow-card">
        <span class="font-bold">{{ a.title }}</span>
        <a
          :href="a.url"
          target="_blank"
          rel="nofollow ugc noopener noreferrer"
          class="break-all font-mono text-xs text-link"
          >{{ a.url }}</a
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
// Articles en attente de validation (I-3), contenu de l'onglet « Articles à valider » de la page Modération :
// publier se confirme, refuser demande un motif montré à l'auteur. La liste est paginée (audit Q-020) ; `total`
// remonte à la vue, qui l'affiche dans le libellé de l'onglet.
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { ElMessageBox } from "element-plus";
import { moderationApi } from "@/api/client";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { usePagination } from "@/composables/usePagination";
import { useNotificationsStore } from "@/stores/notifications";
import { itemLabel } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import type { Article } from "@/api/types";

const emit = defineEmits<{ total: [n: number] }>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const notifications = useNotificationsStore();
const {
  data: articles,
  total,
  page,
  perPage,
  loading,
  load: fetchPage,
  goToPage,
} = usePagination<Article>((params) => moderationApi.pendingArticles(params));

async function load() {
  try {
    await fetchPage();
    // Dernier article de la page décidé : on revient à la précédente.
    if (articles.value.length === 0 && page.value > 1) {
      goToPage(page.value - 1);
      await fetchPage();
    }
    emit("total", total.value);
  } catch (e) {
    notifyError(e);
  }
}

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
    try {
      const res = await ElMessageBox.prompt(
        t("moderation.rejectPrompt"),
        t("moderation.reject"),
        {
          confirmButtonText: t("moderation.reject"),
          cancelButtonText: t("common.cancel"),
          confirmButtonClass: "el-button--danger",
          inputValidator: (v: string) => !!v?.trim() || t("errors.required"),
        },
      );
      reason = res.value.trim();
    } catch {
      return;
    }
  }
  try {
    await moderationApi.reviewArticle(id, publish, reason);
    notifySuccess(
      t(publish ? "moderation.done.publish" : "moderation.done.reject"),
    );
    await load();
    notifications.refresh().catch(() => undefined);
  } catch (e) {
    notifyError(e);
  }
}

onMounted(load);
</script>
