<template>
  <!-- Une langue, ou plusieurs, choisies par leur nom ; leur code ISO 639 est enregistré (`x-widget: language`). -->
  <ElSelect
    :id="id"
    v-control-aria="control ?? {}"
    :model-value="multiple ? values : (values[0] ?? '')"
    :multiple="multiple"
    :placeholder="placeholder ?? t('schema.form.choose')"
    filterable
    clearable
    :reserve-keyword="false"
    :filter-method="(q: string) => (query = q)"
    @update:model-value="update"
    @visible-change="onVisible"
    @focus="opened = true"
    @blur="emit('blur')"
  >
    <template #tag="tags"><SelectTags v-bind="tags" /></template>
    <ElOption
      v-for="o in options"
      :key="o.code"
      :label="o.name"
      :value="o.code"
    />
  </ElSelect>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { vControlAria, type ControlAria } from "@/lib/controlAria";
import { languageOptions, matchesLanguage } from "@/lib/languages";
import { languageName } from "@/lib/schema";
import SelectTags from "./SelectTags.vue";

const props = defineProps<{
  id: string;
  modelValue?: unknown;
  multiple?: boolean;
  /** Requis, en erreur, message : ce que le sélecteur annonce. */
  control?: ControlAria;
  placeholder?: string;
}>();
const emit = defineEmits<{
  /** Un code, ou une liste de codes ; `undefined` quand il ne reste rien. */
  "update:modelValue": [value: string | string[] | undefined];
  blur: [];
}>();

const { t } = useI18n();
const { lang } = useLang();
const query = ref("");
/** La longue liste n'est rendue qu'à la première ouverture ; avant, les seules langues choisies. */
const opened = ref(false);

const values = computed(() =>
  (Array.isArray(props.modelValue)
    ? props.modelValue
    : [props.modelValue]
  ).filter((v): v is string => typeof v === "string" && v !== ""),
);

const options = computed(() =>
  opened.value
    ? languageOptions(lang.value, values.value).filter((o) =>
        matchesLanguage(o, query.value),
      )
    : values.value.map((code) => ({
        code,
        name: languageName(code, lang.value),
      })),
);

function onVisible(visible: boolean) {
  if (visible) opened.value = true;
  else query.value = "";
}

function update(value: unknown) {
  query.value = ""; // la recherche suivante repart de toutes les langues
  emit(
    "update:modelValue",
    Array.isArray(value)
      ? value.length
        ? (value as string[])
        : undefined
      : (value as string) || undefined,
  );
}
</script>
