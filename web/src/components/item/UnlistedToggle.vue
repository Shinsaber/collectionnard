<template>
  <!-- Types masqués par défaut du catalogue (x-unlisted) : ce que la liste ne montre pas, et de quoi le montrer. -->
  <ElCheckbox
    v-if="hidden.length > 0"
    :model-value="modelValue"
    class="h-auto! min-h-6 leading-snug! whitespace-normal! pointer-coarse:min-h-11"
    data-test="show-unlisted"
    @update:model-value="emit('update:modelValue', Boolean($event))"
  >
    {{ label }}
  </ElCheckbox>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { isUnlisted, typeTitle } from "@/lib/schema";
import type { ItemType } from "@/api/types";

/** Types nommés quand la liste est longue ; jusqu'à un de plus, tous le sont. */
const NAMED = 2;

const props = defineProps<{ modelValue: boolean; itemTypes: ItemType[] }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();
const { t } = useI18n();
const { lang } = useLang();

const hidden = computed(() =>
  props.itemTypes.filter((it) => isUnlisted(it.attributes_schema)),
);
const label = computed(() => {
  const names = hidden.value.map((it) => typeTitle(it, lang.value));
  if (names.length <= NAMED + 1)
    return t("items.list.showUnlisted", { types: names.join(", ") });
  const count = names.length - NAMED;
  return t(
    "items.list.showUnlistedMore",
    { types: names.slice(0, NAMED).join(", "), count },
    count,
  );
});
</script>
