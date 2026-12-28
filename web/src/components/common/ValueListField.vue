<template>
  <!-- Liste de valeurs (version 1.0, lot 8b) : une étiquette par valeur, à la manière des tags. Entrée ou la sortie du
       champ ajoute ce qui est saisi ; Retour arrière dans le champ vide reprend la dernière valeur pour la corriger. -->
  <div class="flex flex-col gap-2">
    <ul
      v-if="values.length"
      class="flex flex-wrap gap-2"
      :aria-label="label"
      data-test="value-list"
    >
      <li v-for="(v, i) in values" :key="i" class="max-w-full">
        <RemovableTag
          :class="{ 'ring-2 ring-danger': isWrong(v), 'font-mono': mono }"
          :remove-label="t('schema.form.listRemove', { value: String(v) })"
          @remove="remove(i)"
          >{{ v }}</RemovableTag
        >
      </li>
    </ul>
    <ElInput
      :id="id"
      ref="input"
      v-model="draft"
      v-control-aria="control ?? {}"
      :inputmode="inputmode"
      :placeholder="t('schema.form.listPlaceholder')"
      @keydown.enter="onEnter"
      @keydown.backspace="onBackspace"
      @change="add(draft)"
      @blur="onBlur"
    >
      <template v-if="scan" #append>
        <ScanButton @detected="(code) => add(code)" />
      </template>
    </ElInput>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import { vControlAria, type ControlAria } from "@/lib/controlAria";
import { checkValue, type Schema } from "@/lib/validateValue";
import RemovableTag from "./RemovableTag.vue";
import ScanButton from "./ScanButton.vue";

const props = defineProps<{
  id: string;
  label: string;
  modelValue?: unknown;
  /** Schéma d'une valeur (`items`). */
  items: Schema;
  /** Requis, en erreur, message : ce que la saisie annonce. */
  control?: ControlAria;
  /** Identifiants : bouton du scanner, chasse fixe. */
  scan?: boolean;
  /** Chiffres seuls : pavé numérique. */
  numeric?: boolean;
}>();
const emit = defineEmits<{
  /** `undefined` pour une liste vidée : l'API ne reçoit pas []. */
  "update:modelValue": [value: unknown[] | undefined];
  blur: [];
}>();

const { t } = useI18n();
const draft = ref("");
const input = ref<{ focus: () => void } | null>(null);
const values = computed(() =>
  Array.isArray(props.modelValue) ? (props.modelValue as unknown[]) : [],
);
const mono = computed(() => props.scan);
const isNumber = computed(
  () => props.items.type === "integer" || props.items.type === "number",
);
const inputmode = computed(() => {
  if (props.items.type === "number") return "decimal";
  return props.numeric || isNumber.value ? "numeric" : undefined;
});

/** Valeur refusée par le schéma : gardée et signalée, le message du champ dit pourquoi. */
const isWrong = (v: unknown) => checkValue(props.items, v) !== null;

function read(text: string): unknown {
  if (!isNumber.value) return text;
  const n = Number(text.replace(",", "."));
  return Number.isNaN(n) ? text : n;
}

function set(list: unknown[]) {
  emit("update:modelValue", list.length ? list : undefined);
}

/** Ajoute une valeur, ou plusieurs collées et séparées par des points-virgules ; une valeur déjà là est ignorée. */
function add(text: string) {
  const list = [...values.value];
  for (const part of text.split(/[;\n]/)) {
    const v = part.trim() && read(part.trim());
    if (v !== "" && !list.includes(v)) list.push(v);
  }
  draft.value = "";
  if (list.length !== values.value.length) set(list);
}

async function remove(index: number) {
  set(values.value.filter((_, i) => i !== index));
  await nextTick();
  input.value?.focus();
}

/** Champ vide : Entrée garde son sens dans le formulaire. */
function onEnter(e: Event) {
  if (!draft.value.trim()) return;
  e.preventDefault();
  add(draft.value);
}

function onBackspace(e: Event) {
  const last = values.value[values.value.length - 1];
  if (draft.value || last === undefined) return;
  e.preventDefault();
  draft.value = String(last);
  set(values.value.slice(0, -1));
}

function onBlur() {
  add(draft.value);
  emit("blur");
}
</script>
