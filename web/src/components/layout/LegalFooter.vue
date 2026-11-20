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
  </nav>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { LEGAL_KINDS, legalPath } from "@/lib/legal";

const { t } = useI18n();
</script>
