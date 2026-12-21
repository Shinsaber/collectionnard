<template>
  <!-- Bouton « Lire un texte » d'un champ de texte multilingue (lot M6) : ouvre la lecture d'un texte imprimé, dans
       la langue de l'onglet, et relaie le texte relu. Le dialogue se charge au premier clic. -->
  <ElButton
    size="small"
    :aria-label="
      t('common.textScan.buttonFor', { field: label, lang: lang.toUpperCase() })
    "
    data-test="text-scan-button"
    @click="openDialog"
  >
    <i class="pi pi-camera mr-1.5" aria-hidden="true"></i>
    {{ t("common.textScan.button") }}
  </ElButton>
  <TextScanDialog
    v-if="opened"
    v-model:visible="visible"
    :label="label"
    :lang="lang"
    :current="current"
    :publisher-field="publisherField"
    @insert="(text, mode) => emit('insert', text, mode)"
    @to-publisher="(text) => emit('to-publisher', text)"
  />
</template>

<script setup lang="ts">
import { defineAsyncComponent, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { Lang } from "@/i18n/langs";

// Chargé au premier clic : la lecture de texte ne pèse rien sur un formulaire qui ne s'en sert pas.
const TextScanDialog = defineAsyncComponent(
  () => import("./TextScanDialog.vue"),
);

defineProps<{
  label: string;
  lang: Lang;
  current?: string;
  publisherField?: string | null;
}>();
const emit = defineEmits<{
  insert: [text: string, mode: "replace" | "append"];
  "to-publisher": [text: string];
}>();
const { t } = useI18n();

const opened = ref(false);
const visible = ref(false);

function openDialog() {
  opened.value = true;
  visible.value = true;
}
</script>
