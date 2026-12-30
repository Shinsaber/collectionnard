<template>
  <section v-if="graph" :aria-labelledby="titleId" data-test="proposal-graph">
    <h3 :id="titleId" class="font-bold">{{ t("proposals.graph.title") }}</h3>
    <p class="mb-2.5 text-sm text-muted">{{ t("proposals.graph.intro") }}</p>
    <GraphCanvas
      :key="graph.root.id"
      :graph="graph"
      :notes="notes"
      :summary="t('proposals.graph.title')"
      class="h-[60dvh] max-h-120"
      @open="(node) => emit('open', node.id)"
    />
    <p
      v-if="unseen"
      class="mt-2 text-sm text-muted"
      data-test="proposal-graph-unseen"
    >
      {{ t("proposals.graph.unseen", unseen) }}
    </p>
  </section>
</template>

<script setup lang="ts">
// Une proposition dans le graphe des relations : où se rangent les items proposés, et à quelles fiches ils se relient.
import { computed, useId } from "vue";
import { useI18n } from "vue-i18n";
import GraphCanvas from "@/components/graph/GraphCanvas.vue";
import { proposalGraph } from "@/lib/proposalGraph";
import { useMetaTypes } from "@/stores/metaTypes";
import type { Proposal, ProposalItemRef, ProposalPayload } from "@/api/types";

const props = defineProps<{
  payload: ProposalPayload;
  base?: Proposal["base"];
  /** Fiches du catalogue reliées sans être modifiées. */
  linked?: ProposalItemRef[];
}>();
const emit = defineEmits<{ open: [id: string] }>();
const { t } = useI18n();
const metaTypes = useMetaTypes();
const titleId = useId();

const typeName = (id: string) =>
  [...metaTypes.itemTypes, ...metaTypes.relationTypes].find((x) => x.id === id)
    ?.name ?? id;
const graph = computed(() =>
  proposalGraph(props.payload, props.linked ?? [], typeName),
);
/** Un item sans mention est nouveau. */
const notes = computed(
  () =>
    new Map([
      ...(props.linked ?? []).map(
        (l) => [l.id, t("proposals.graph.inCatalog")] as const,
      ),
      ...Object.keys(props.base?.items ?? {}).map(
        (id) => [id, t("proposals.updated")] as const,
      ),
    ]),
);
/** Items proposés qu'aucun chemin ne relie au point de départ. */
const unseen = computed(() => {
  if (!graph.value) return 0;
  const seen = new Set(
    [graph.value.root, ...graph.value.nodes].map((n) => n.id),
  );
  return (props.payload.items ?? []).filter((it) => !seen.has(it.id)).length;
});
</script>
