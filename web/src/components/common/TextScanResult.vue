<template>
  <!-- Résultat d'une lecture de texte (lot M6) : texte modifiable, l'autre lecture à portée (chacune garde ses
       corrections), autre photo, et le rappel du champ réservé au texte d'un éditeur. -->
  <div class="flex flex-col gap-3" data-test="text-scan-result">
    <p
      v-if="!texts[shown].trim()"
      class="text-sm text-muted"
      data-test="text-scan-empty"
    >
      {{ t("common.textScan.empty") }}
    </p>
    <label :for="id" class="text-[13px] font-bold text-ink">
      {{ t("common.textScan.result", { lang: lang.toUpperCase() }) }}
    </label>
    <ElInput
      :id="id"
      :model-value="texts[shown]"
      type="textarea"
      :autosize="{ minRows: 4, maxRows: 14 }"
      :lang="lang"
      data-test="text-scan-text"
      @update:model-value="setText(String($event ?? ''))"
    />
    <div class="flex flex-wrap gap-2">
      <ElButton
        v-if="hasOther || shown === 1"
        data-test="text-scan-other"
        @click="shown = shown === 0 ? 1 : 0"
      >
        <i class="pi pi-sync mr-2" aria-hidden="true"></i>
        {{
          shown === 0
            ? t("common.textScan.otherReading")
            : t("common.textScan.firstReading")
        }}
      </ElButton>
      <ElButton data-test="text-scan-again" @click="emit('other-photo')">
        <i class="pi pi-camera mr-2" aria-hidden="true"></i>
        {{ t("common.textScan.otherPhoto") }}
      </ElButton>
    </div>
    <ElAlert
      v-if="publisherField"
      type="info"
      :closable="false"
      show-icon
      data-test="text-scan-publisher"
    >
      <p>{{ t("common.textScan.publisher", { field: publisherField }) }}</p>
      <ElButton
        class="mt-2"
        :disabled="!texts[shown].trim()"
        data-test="text-scan-to-publisher"
        @click="emit('to-publisher')"
        >{{
          t("common.textScan.toPublisher", { field: publisherField })
        }}</ElButton
      >
    </ElAlert>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from "vue";
import { useI18n } from "vue-i18n";
import type { Lang } from "@/i18n/langs";

defineProps<{
  lang: Lang;
  /** Champ du type réservé au texte d'un éditeur, quand ce n'est pas celui-ci. */
  publisherField?: string | null;
}>();
const emit = defineEmits<{ "other-photo": []; "to-publisher": [] }>();
/** Les deux lectures, la proposée d'abord. */
const texts = defineModel<[string, string]>("texts", { required: true });
const shown = defineModel<0 | 1>("shown", { required: true });

const { t } = useI18n();
const id = useId();

/** L'autre lecture vaut d'être montrée : non vide et différente. */
const hasOther = computed(
  () =>
    texts.value[1].trim() !== "" &&
    texts.value[1].trim() !== texts.value[0].trim(),
);

function setText(value: string) {
  const next: [string, string] = [...texts.value];
  next[shown.value] = value;
  texts.value = next;
}
</script>
