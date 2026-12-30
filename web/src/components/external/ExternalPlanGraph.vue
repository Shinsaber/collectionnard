<template>
  <div>
    <!-- La clé : un autre point de départ recentre la vue. -->
    <GraphCanvas
      :key="root"
      :graph="view.graph"
      :marks="view.marks"
      :notes="notes"
      :summary="summary"
      class="h-[70dvh] max-h-140"
      @open="(node) => edit(node.id)"
    />
    <p
      v-if="unseen"
      class="mt-2 text-sm text-muted"
      data-test="plan-graph-unseen"
    >
      {{ t("admin.external.graph.unseen", unseen) }}
    </p>

    <ExternalNodeEditDialog
      v-model:visible="editOpen"
      :node="editing"
      :current="editing ? effectiveAttributes(editing, overrides) : {}"
      :corrected="!!editing && editing.key in overrides"
      @save="(key, attributes) => emit('save', key, attributes)"
      @restore="(key) => emit('restore', key)"
    />
  </div>
</template>

<script setup lang="ts">
// L'import simulé dans le graphe des relations : ce qui est refusé en rouge, ce que le catalogue a déjà en toutes
// lettres. Une fiche ouvre la correction de son item.
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import GraphCanvas from "@/components/graph/GraphCanvas.vue";
import { planGraph, type PlanIssue } from "@/lib/externalIssues";
import { effectiveAttributes, type Overrides } from "@/lib/externalPlan";
import { useMetaTypes } from "@/stores/metaTypes";
import ExternalNodeEditDialog from "./ExternalNodeEditDialog.vue";
import type { ExternalNode, ExternalPlan } from "@/api/types";

const props = defineProps<{
  plan: ExternalPlan;
  selected: string[];
  overrides: Overrides;
  /** Clé du nœud de départ. */
  root: string;
  /** Nom du graphe pour un lecteur d'écran. */
  summary: string;
  issues?: PlanIssue[];
}>();
const emit = defineEmits<{
  save: [key: string, attributes: Record<string, unknown>];
  restore: [key: string];
}>();
const { t } = useI18n();
const metaTypes = useMetaTypes();

const typeName = (id: string) =>
  [...metaTypes.itemTypes, ...metaTypes.relationTypes].find((x) => x.id === id)
    ?.name ?? id;
const view = computed(() =>
  planGraph(
    props.plan,
    props.selected,
    props.overrides,
    props.issues ?? [],
    props.root,
    typeName,
  ),
);

/** Un item sans mention est nouveau. */
const notes = computed(() => {
  const on = new Set(props.selected);
  return new Map(
    props.plan.nodes
      .filter((n) => n.existing_item_id)
      .map((n) => {
        const written =
          on.has(n.key) &&
          (n.status !== "unchanged" || n.key in props.overrides);
        return [
          n.key,
          written
            ? t("admin.external.statuses.update")
            : t("admin.external.graph.inCatalog"),
        ];
      }),
  );
});

/** Items cochés qu'aucun chemin ne relie au point de départ. */
const unseen = computed(() => {
  const seen = new Set(view.value.graph.nodes.map((n) => n.id));
  return props.selected.filter((k) => k !== props.root && !seen.has(k)).length;
});

const editing = ref<ExternalNode | null>(null);
const editOpen = ref(false);
function edit(key: string) {
  editing.value = props.plan.nodes.find((n) => n.key === key) ?? null;
  editOpen.value = true;
}
defineExpose({ edit });
</script>
