<template>
  <!-- Date enregistrée à la sortie du champ ou à Entrée, jamais à chaque segment saisi : au clavier, Chrome émet
       `change` dès qu'un segment est valide (2027 donnait 0002, 0020, 0202 puis 2027). Une date incomplète
       (`badInput`), ou vide quand elle est requise, revient à la valeur enregistrée (audit U-021). -->
  <ElInput
    v-model="draft"
    type="date"
    size="small"
    class="w-40!"
    :min="min"
    :max="max"
    :aria-label="label"
    @blur="commit"
    @keydown.enter="commit"
  />
</template>

<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{
  /** Date enregistrée (AAAA-MM-JJ), vide s'il n'y en a pas. */
  modelValue: string;
  /** Nom accessible du champ. */
  label: string;
  min?: string;
  max?: string;
  /** Une date vide n'est pas une valeur : elle revient à la date enregistrée. */
  required?: boolean;
}>();
const emit = defineEmits<{ commit: [value: string] }>();

const draft = ref(props.modelValue);
/** Dernière date transmise : Entrée puis la sortie du champ ne l'envoient qu'une fois. */
let sent = props.modelValue;
watch(
  () => props.modelValue,
  (v) => {
    draft.value = v;
    sent = v;
  },
);

function commit(e: Event) {
  const input = e.target as HTMLInputElement | null;
  if (input?.validity?.badInput || (props.required && !draft.value)) {
    draft.value = props.modelValue;
    return;
  }
  if (draft.value === sent) return;
  sent = draft.value;
  emit("commit", draft.value);
}
</script>
