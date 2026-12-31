<template>
  <!-- Contraintes d'une liste de valeurs : nature et motif d'une valeur, nombre de valeurs, doublons. -->
  <div class="flex flex-col gap-1">
    <label :for="`${uid}-items`" class="text-xs text-muted">{{
      t("schema.constraints.itemsType")
    }}</label>
    <ChoiceSelect
      :id="`${uid}-items`"
      :model-value="itemsType"
      :options="options.map((o) => ({ value: o.value, label: t(o.labelKey) }))"
      @update:model-value="setItemsType"
    />
  </div>
  <div
    v-if="features.pattern && itemsType === 'string'"
    class="flex flex-col gap-1"
  >
    <label :for="`${uid}-pattern`" class="text-xs text-muted">{{
      t("schema.constraints.itemsPattern")
    }}</label>
    <ElInput
      :id="`${uid}-pattern`"
      :model-value="(field.itemsExtra?.pattern as string | undefined) ?? ''"
      :placeholder="t('schema.example', { v: '^[A-Z]{2}$' })"
      class="font-mono"
      @update:model-value="setPattern(String($event ?? ''))"
    />
  </div>
  <div v-if="features.minItems" class="flex flex-col gap-1">
    <label :for="`${uid}-minitems`" class="text-xs text-muted">{{
      t("schema.constraints.minItems")
    }}</label>
    <ElInputNumber
      :id="`${uid}-minitems`"
      :model-value="field.minItems ?? undefined"
      :min="0"
      @update:model-value="emit('update:field', { minItems: $event })"
    />
  </div>
  <div v-if="features.maxItems" class="flex flex-col gap-1">
    <label :for="`${uid}-maxitems`" class="text-xs text-muted">{{
      t("schema.constraints.maxItems")
    }}</label>
    <ElInputNumber
      :id="`${uid}-maxitems`"
      :model-value="field.maxItems ?? undefined"
      :min="0"
      @update:model-value="emit('update:field', { maxItems: $event })"
    />
  </div>
  <ElCheckbox
    v-if="features.uniqueItems"
    :model-value="field.uniqueItems ?? false"
    data-test="unique-items"
    @update:model-value="emit('update:field', { uniqueItems: Boolean($event) })"
    >{{ t("schema.constraints.uniqueItems") }}</ElCheckbox
  >
</template>

<script setup lang="ts">
import { computed, useId } from "vue";
import { useI18n } from "vue-i18n";
import ChoiceSelect from "@/components/common/ChoiceSelect.vue";
import {
  arrayItemTypeOptions,
  type SchemaBuilderFeatures,
  type SchemaField,
} from "./schemaBuilderTypes";

const props = defineProps<{
  field: SchemaField;
  features: SchemaBuilderFeatures;
}>();
const emit = defineEmits<{ "update:field": [patch: Partial<SchemaField>] }>();

const { t } = useI18n();
const uid = useId();
const itemsType = computed(() => props.field.itemsType ?? "string");

/** Une liste d'objets (écrite hors de l'éditeur, ex. `sources`) garde sa nature, sous son nom. */
const options = computed(() =>
  arrayItemTypeOptions.some((o) => o.value === itemsType.value)
    ? arrayItemTypeOptions
    : [
        ...arrayItemTypeOptions,
        { labelKey: `schema.types.${itemsType.value}`, value: itemsType.value },
      ],
);

/** Une autre nature de valeur : les choix et le motif d'un texte ne valent plus. */
function setItemsType(type: string) {
  emit("update:field", {
    itemsType: type,
    enum: null,
    enumLabels: null,
    itemsExtra: {},
    identifier: false,
  });
}

function setPattern(pattern: string) {
  const itemsExtra = { ...props.field.itemsExtra };
  if (pattern) itemsExtra.pattern = pattern;
  else delete itemsExtra.pattern;
  emit("update:field", { itemsExtra });
}
</script>
