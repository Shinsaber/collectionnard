<template>
  <!-- Choix d'un sélecteur multiple (slot `tag` d'ElSelect) : la croix d'Element Plus fait 14 px et ne dit pas ce
       qu'elle retire (audit U-062 ; version 1.0, lot 8c). -->
  <RemovableTag
    v-for="choice in data"
    :key="String(choice.value)"
    :remove-label="
      t('schema.form.listRemove', { value: String(choice.currentLabel) })
    "
    @remove="deleteTag($event, choice)"
    >{{ choice.currentLabel }}</RemovableTag
  >
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import RemovableTag from "./RemovableTag.vue";

/** Un choix, tel que le slot le donne. */
interface Choice {
  value: unknown;
  currentLabel: string | number;
}
defineProps<{
  data: Choice[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- signature du slot d'Element Plus
  deleteTag: (event: MouseEvent, choice: any) => void;
}>();
const { t } = useI18n();
</script>
