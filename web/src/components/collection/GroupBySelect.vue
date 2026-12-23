<template>
  <!-- « Regrouper par » (version 1.0, lot 6) : les types qui contiennent des items de la collection ; rien sans choix. -->
  <ElSelect
    v-if="options.length"
    v-model="selected"
    class="w-52!"
    :aria-label="t('groups.by')"
    data-test="group-by"
  >
    <ElOption :label="t('groups.none')" :value="NO_GROUP" />
    <ElOption
      v-for="o in options"
      :key="o.id"
      :label="t('groups.byType', { type: typeTitle(o, lang) })"
      :value="o.id"
    />
  </ElSelect>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { NO_GROUP } from "@/lib/grouping";
import { typeTitle } from "@/lib/schema";
import type { ItemType } from "@/api/types";

defineProps<{ options: ItemType[] }>();
/** Type des parents, ou `NO_GROUP`. */
const selected = defineModel<string>({ required: true });

const { t } = useI18n();
const { lang } = useLang();
</script>
