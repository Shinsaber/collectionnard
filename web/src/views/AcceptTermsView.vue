<template>
  <article class="mx-auto flex w-full max-w-3xl flex-col gap-5">
    <!-- Nouvelle version des conditions d'utilisation à accepter (Phase 8) : le routeur y mène tant qu'elle ne l'est
       pas. Refuser, c'est se déconnecter, ou partir avec ses données (audit S-026). -->
    <PageHeader :title="t('legal.accept.title')" />
    <p>{{ t("legal.accept.intro") }}</p>
    <ElAlert
      v-if="changed"
      type="warning"
      :closable="false"
      show-icon
      :title="t('legal.accept.changed')"
      data-test="terms-changed"
    />
    <AppSpinner v-if="loading" />
    <LoadError v-else-if="error" :error="error" @retry="load" />
    <template v-else-if="doc">
      <LegalArticle :doc="doc" class="rounded-2xl bg-surface p-5 shadow-card" />
      <div class="flex flex-wrap items-center gap-3">
        <ElButton
          type="primary"
          size="large"
          :loading="saving"
          data-test="accept-terms"
          @click="accept"
          >{{ t("legal.accept.submit") }}</ElButton
        >
        <ElButton size="large" text data-test="refuse-terms" @click="logout">{{
          t("legal.accept.logout")
        }}</ElButton>
      </div>
      <p class="text-sm text-muted">{{ t("legal.accept.refuse") }}</p>
      <!-- Audit S-026 : refuser, c'est aussi pouvoir partir avec ses données, comme les conditions le promettent ; le
         serveur laisse passer l'export et la suppression du compte. -->
      <MyDataCard leaving />
    </template>
  </article>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { extractApiError, legalApi } from "@/api/client";
import type { LegalDocument } from "@/api/types";
import { useAuthStore } from "@/stores/auth";
import { useNotify } from "@/composables/useNotify";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import LegalArticle from "@/components/legal/LegalArticle.vue";
import MyDataCard from "@/components/account/MyDataCard.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const { notifyError, notifySuccess } = useNotify();

const doc = ref<LegalDocument | null>(null);
const loading = ref(true);
const error = ref<unknown>(null);
const saving = ref(false);
/** Une version plus récente a paru pendant la lecture : elle remplace l'ancienne. */
const changed = ref(false);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    doc.value = await legalApi.get("terms");
  } catch (e) {
    error.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

/** Retour à la page demandée, jamais vers un autre site. */
function target(): string {
  const r = route.query.redirect;
  return typeof r === "string" && /^\/(?!\/)/.test(r) ? r : "/";
}

async function accept() {
  if (!doc.value) return;
  saving.value = true;
  try {
    await auth.acceptTerms(doc.value.version);
    notifySuccess(t("legal.accept.accepted"));
    await router.replace(target());
  } catch (e) {
    if (extractApiError(e).code === "terms_outdated") {
      changed.value = true;
      await load();
    } else notifyError(e);
  } finally {
    saving.value = false;
  }
}

async function logout() {
  await auth.logout();
  await router.replace({ name: "login" });
}
</script>
