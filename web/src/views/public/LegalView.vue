<template>
  <article class="mx-auto flex w-full max-w-3xl flex-col gap-5">
    <!-- Texte légal de l'instance (Phase 8) : public, avec ou sans session, dans la coquille des pages publiques. -->
    <PageHeader :title="title" :eyebrow="t('legal.footer')" />
    <AppSpinner v-if="loading" />
    <ElAlert
      v-else-if="missing"
      type="info"
      :closable="false"
      show-icon
      :title="t('legal.notPublished')"
      data-test="not-published"
    />
    <LoadError v-else-if="error" :error="error" @retry="load" />
    <LegalArticle v-else-if="doc" :doc="doc" />
    <!-- Ce que fait le logiciel, publié ou non par l'admin : stockages de l'appareil, notices des logiciels. -->
    <template v-if="!loading">
      <StorageList v-if="kind === 'privacy'" />
      <ThirdPartyLicenses v-if="kind === 'sources'" />
    </template>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { isAxiosError } from "axios";
import { legalApi } from "@/api/client";
import type { LegalDocument } from "@/api/types";
import { usePageTitle } from "@/composables/usePageTitle";
import { LEGAL_PAGES, isLegalPage } from "@/lib/legal";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import LegalArticle from "@/components/legal/LegalArticle.vue";
import StorageList from "@/components/legal/StorageList.vue";
import ThirdPartyLicenses from "@/components/legal/ThirdPartyLicenses.vue";

const { t } = useI18n();
const route = useRoute();
// La route n'accepte que les pages connues (`/legal/:page(notice|terms|privacy|sources)`).
const kind = computed(() => {
  const page = route.params.page;
  return LEGAL_PAGES[isLegalPage(page) ? page : "notice"];
});
const title = computed(() => t(`legal.kinds.${kind.value}`));
usePageTitle(() => title.value);

const doc = ref<LegalDocument | null>(null);
const loading = ref(true);
/** Aucune version publiée : un message, pas une erreur. */
const missing = ref(false);
const error = ref<unknown>(null);

async function load() {
  loading.value = true;
  missing.value = false;
  error.value = null;
  doc.value = null;
  try {
    doc.value = await legalApi.get(kind.value);
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 404) missing.value = true;
    else error.value = e;
  } finally {
    loading.value = false;
  }
}
// D'une page légale à l'autre (pied de page), le composant reste : on recharge.
watch(kind, load, { immediate: true });
</script>
