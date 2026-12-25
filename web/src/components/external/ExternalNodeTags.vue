<template>
  <span class="inline-flex flex-wrap gap-1">
    <ElTag size="small" :type="STATUS_TAG[node.status]">{{
      t(`admin.external.statuses.${node.status}`)
    }}</ElTag>
    <ElTag v-if="node.note" size="small" type="warning">{{
      t(`admin.external.notes.${node.note}`)
    }}</ElTag>
    <ElTag v-if="corrected" size="small" type="primary">{{
      t("admin.external.edit.corrected")
    }}</ElTag>
  </span>
</template>

<script setup lang="ts">
// État d'un nœud de l'aperçu d'un import externe : face au catalogue, remarque du connecteur, correction faite.
import { useI18n } from "vue-i18n";
import type { ExternalNode, ExternalNodeStatus } from "@/api/types";

defineProps<{ node: ExternalNode; corrected?: boolean }>();

const STATUS_TAG: Record<ExternalNodeStatus, "success" | "warning" | "info"> = {
  new: "success",
  update: "warning",
  unchanged: "info",
};
const { t } = useI18n();
</script>
