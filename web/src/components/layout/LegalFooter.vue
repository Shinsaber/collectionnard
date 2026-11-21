<template>
  <nav
    :aria-label="t('legal.footer')"
    class="flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-muted"
    data-test="legal-footer"
  >
    <!-- Phase 8 : les textes légaux sont accessibles de toute page, publique ou non (LCEN). -->
    <RouterLink
      v-for="kind in LEGAL_KINDS"
      :key="kind"
      :to="legalPath(kind)"
      class="inline-flex min-h-6 items-center underline-offset-2 hover:underline pointer-coarse:min-h-11"
      >{{ t(`legal.kinds.${kind}`) }}</RouterLink
    >
    <!-- Signaler un contenu (Phase 8, lot 4) : l'adresse de la page d'où l'on vient remplit déjà le formulaire. -->
    <RouterLink
      v-if="!route.path.startsWith('/report')"
      :to="{ path: '/report', query: { url: pageUrl } }"
      class="inline-flex min-h-6 items-center underline-offset-2 hover:underline pointer-coarse:min-h-11"
      data-test="report-link"
      >{{ t("legal.report") }}</RouterLink
    >
  </nav>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { LEGAL_KINDS, legalPath } from "@/lib/legal";

const { t } = useI18n();
const route = useRoute();
const pageUrl = computed(() => window.location.origin + route.fullPath);
</script>
