<template>
  <section class="flex flex-col gap-3" aria-labelledby="third-party-title">
    <!-- Logiciels et polices embarqués (scripts/licenses.mjs, à la construction) : leurs licences demandent que leurs
         notices accompagnent l'application (Phase 8, lot 1b). -->
    <h2 id="third-party-title" class="text-lg font-bold">
      {{ t("legal.thirdParty.title") }}
    </h2>
    <p class="text-sm text-muted">{{ t("legal.thirdParty.intro") }}</p>
    <AppSpinner v-if="loading" />
    <p
      v-else-if="missing"
      class="text-sm text-muted"
      data-test="third-party-missing"
    >
      {{ t("legal.thirdParty.unavailable") }}
    </p>
    <LoadError v-else-if="error" :error="error" @retry="load" />
    <template v-else>
      <TextLink
        href="/third-party-licenses.txt"
        target="_blank"
        underline
        data-test="third-party-texts"
        >{{ t("legal.thirdParty.fullTexts") }}</TextLink
      >
      <ul
        class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2"
        data-test="third-party-list"
      >
        <li
          v-for="p in packages"
          :key="`${p.name}@${p.version}`"
          class="flex flex-wrap gap-x-2 [overflow-wrap:anywhere]"
        >
          <TextLink
            v-if="p.homepage"
            :href="p.homepage"
            target="_blank"
            rel="noopener noreferrer"
            underline
            >{{ p.name }}</TextLink
          >
          <span v-else>{{ p.name }}</span>
          <span class="font-mono text-xs text-muted"
            >{{ p.version }} · {{ p.license }}</span
          >
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { isAxiosError } from "axios";
import TextLink from "@/components/common/TextLink.vue";
import { legalApi } from "@/api/client";
import type { ThirdPartyLicense } from "@/api/types";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";

const { t } = useI18n();
const packages = ref<ThirdPartyLicense[]>([]);
const loading = ref(true);
/** Fichier absent (serveur de développement) : un message, pas une erreur. */
const missing = ref(false);
const error = ref<unknown>(null);

async function load() {
  loading.value = true;
  missing.value = false;
  error.value = null;
  try {
    packages.value = await legalApi.thirdParty();
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 404) missing.value = true;
    else error.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>
