<template>
  <!-- Nombre entre deux bornes. Sans valeur : « — » et curseur atténué, la borne basse n'est pas une valeur ;
       « Effacer » vide un champ facultatif (audit U-020). -->
  <div class="flex items-center gap-3">
    <ElSlider
      :model-value="modelValue ?? min"
      :min="min"
      :max="max"
      :step="integer ? 1 : 0.01"
      class="flex-1"
      :class="{ 'opacity-50': modelValue === undefined }"
      :aria-label="label"
      :format-value-text="valueText"
      @update:model-value="emit('update:modelValue', $event as number)"
      @click="rateMinimum"
      @keydown.home="rateMinimum"
    />
    <output :id="id" class="text-sm font-mono w-12 text-right">{{
      modelValue ?? "—"
    }}</output>
    <ElButton
      v-if="clearable && modelValue !== undefined"
      text
      size="small"
      :aria-label="t('schema.form.clearField', { field: label })"
      :data-test="`clear-${name}`"
      @click="emit('update:modelValue', undefined)"
      >{{ t("schema.form.clear") }}</ElButton
    >
  </div>
</template>

<script setup lang="ts">
import { nextTick } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{
  id: string;
  name: string;
  label: string;
  modelValue?: number;
  min: number;
  max: number;
  integer?: boolean;
  clearable?: boolean;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: number | undefined];
}>();
const { t } = useI18n();

/** Curseur vide choisi à sa borne basse : il y est déjà et n'émet rien, or 0 est une note. */
async function rateMinimum() {
  await nextTick();
  if (props.modelValue === undefined) emit("update:modelValue", props.min);
}

/** Valeur lue par un lecteur d'écran : « Non renseigné » plutôt que la borne basse. */
function valueText(v: number): string {
  return props.modelValue === undefined ? t("schema.form.noValue") : String(v);
}
</script>
