<template>
  <div class="flex flex-col gap-4">
    <!-- Une version publiée d'un texte légal, dans la langue du lecteur ou, à défaut, une autre. -->
    <p class="font-mono text-xs uppercase tracking-wide text-muted">
      {{
        t("legal.version", {
          version: doc.version,
          date: new Date(doc.published_at).toLocaleDateString(lang),
        })
      }}
    </p>
    <ElAlert
      v-if="shown && shown.lang !== lang"
      type="info"
      :closable="false"
      show-icon
      :title="t('legal.otherLang')"
      data-test="other-lang"
    />
    <MarkdownBody
      v-if="shown"
      :source="shown.text"
      document
      :lang="shown.lang"
      class="legal-body"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { LegalDocument } from "@/api/types";
import { useLang } from "@/composables/useLang";
import { legalText } from "@/lib/legal";
import MarkdownBody from "@/components/review/MarkdownBody.vue";

const props = defineProps<{ doc: LegalDocument }>();
const { t } = useI18n();
const { lang } = useLang();
const shown = computed(() => legalText(props.doc, lang.value));
</script>
