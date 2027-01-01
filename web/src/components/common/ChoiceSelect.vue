<template>
  <!-- Liste déroulante de l'application (garde G24). Longue, elle se filtre en tapant, sans accents ni casse ; courte,
       elle ne prend pas de saisie, qui ouvrirait le clavier d'un téléphone pour rien. Attributs et événements vont à
       ElSelect. -->
  <ElSelect
    :multiple="multiple"
    :collapse-tags="collapseTags"
    :collapse-tags-tooltip="collapseTags"
    :filterable="filterable"
    :filter-method="filterable ? (q: string) => (query = q) : undefined"
    :default-first-option="filterable"
    :reserve-keyword="false"
    :no-data-text="query ? t('common.noChoice') : undefined"
    @update:model-value="query = ''"
    @visible-change="query = ''"
  >
    <template v-if="multiple && !collapseTags" #tag="tags"
      ><SelectTags v-bind="tags"
    /></template>
    <ElOption
      v-for="c in shown"
      :key="String(c.value)"
      :label="c.label"
      :value="c.value"
    >
      <template v-if="c.hint">
        {{ c.label }}
        <span class="ml-1 font-mono text-xs text-muted">{{ c.hint }}</span>
      </template>
    </ElOption>
  </ElSelect>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { filterChoices, MAX_UNFILTERED, type Choice } from "@/lib/choices";
import SelectTags from "./SelectTags.vue";

const props = defineProps<{
  options: readonly Choice[];
  multiple?: boolean;
  /** Plusieurs choix tiennent en « premier + n », le reste au survol. */
  collapseTags?: boolean;
}>();

const { t } = useI18n();
const query = ref("");
const filterable = computed(() => props.options.length > MAX_UNFILTERED);
const shown = computed(() => filterChoices(props.options, query.value));
</script>
