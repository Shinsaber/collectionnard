<template>
  <!-- Un lien à l'allure d'un bouton, pas un bouton dans un lien (audit U-063). -->
  <RouterLink
    v-if="workItemId"
    :to="`/items/${workItemId}`"
    class="el-button el-button--primary"
    >{{ t("admin.external.openWork") }}</RouterLink
  >
  <ElButton
    v-if="imported.length"
    data-test="external-collect"
    @click="batchVisible = true"
    >{{ t("batch.addParts") }}…</ElButton
  >
  <ElButton @click="emit('restart')">{{
    t("admin.external.restart")
  }}</ElButton>
  <BatchAddDialog
    v-model:visible="batchVisible"
    :candidates="imported"
    :preselect="false"
  />
</template>

<script setup lang="ts">
// Suites d'un import externe appliqué : la fiche de l'œuvre, l'ajout à une collection, un nouvel import.
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import { useLang } from "@/composables/useLang";
import { importedCandidates } from "@/lib/batch";
import type { Overrides } from "@/lib/externalPlan";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ExternalPlan } from "@/api/types";

const props = defineProps<{
  plan: ExternalPlan;
  selected: string[];
  overrides: Overrides;
  /** Clé de nœud → id de l'item écrit. */
  itemIds: Record<string, string>;
}>();
const emit = defineEmits<{ restart: [] }>();

const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();

/** Œuvre importée (ou complétée). */
const workItemId = computed(() => {
  const key = props.plan.nodes.find((n) => n.role === "work")?.key;
  return key && props.itemIds[key];
});

/** Items écrits ou retrouvés par l'import, à ajouter d'un coup à une collection (version 1.0, lot 5). */
const batchVisible = ref(false);
const imported = computed(() =>
  importedCandidates(
    props.plan,
    props.selected,
    props.overrides,
    props.itemIds,
    { items: metaTypes.itemTypes, relations: metaTypes.relationTypes },
    lang.value,
  ),
);
</script>
