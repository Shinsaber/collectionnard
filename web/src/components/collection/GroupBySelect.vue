<template>
  <!-- « Regrouper par » (version 1.0, lot 6) : les types qui contiennent des items de la collection ; rien sans choix. -->
  <ChoiceSelect
    v-if="options.length"
    v-model="selected"
    class="w-52!"
    :aria-label="t('groups.by')"
    data-test="group-by"
    :options="groupChoices(options, t, lang)"
  />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import ChoiceSelect from "@/components/common/ChoiceSelect.vue";
import { useLang } from "@/composables/useLang";
import { groupChoices } from "@/lib/grouping";
import type { ItemType } from "@/api/types";

defineProps<{ options: ItemType[] }>();
/** Type des parents, ou `NO_GROUP`. */
const selected = defineModel<string>({ required: true });

const { t } = useI18n();
const { lang } = useLang();
</script>
