<template>
  <div>
    <RouterLink
      :to="`/items/${id}`"
      class="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-link pointer-coarse:min-h-11"
    >
      <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i>
      {{ t("common.back") }}
    </RouterLink>

    <PageHeader :title="t('graph.view.title')">
      <template #actions>
        <div class="flex items-center gap-2.5">
          <label for="graph-depth" class="text-sm text-muted">{{
            t("graph.view.depth")
          }}</label>
          <ElInputNumber
            id="graph-depth"
            v-model="maxDepth"
            :min="1"
            :max="auth.isAdmin ? 10 : 5"
            :step="1"
            class="w-32!"
            @change="load"
          />
        </div>
      </template>
    </PageHeader>

    <ElAlert
      v-if="graph?.truncated && !loading"
      type="warning"
      :closable="false"
      show-icon
      class="mb-3"
      :title="t('graph.view.truncated')"
    />

    <AppSpinner v-if="loading" />
    <LoadError
      v-else-if="error"
      :error="error"
      :back="{ to: `/items/${id}`, label: t('graph.view.backToItem') }"
      @retry="load"
    />
    <template v-else-if="graph">
      <!-- Hauteur : l'écran moins l'en-tête (et la barre d'onglets sous `lg`). -->
      <GraphCanvas
        :graph="graph"
        :summary="summary"
        class="h-[calc(100dvh-20rem)] min-h-105 lg:h-[calc(100dvh-13rem)]"
        @open="openNode"
      />
      <GraphNodeList
        :root-id="graph.root.id"
        :nodes="nodes"
        :label="nodeTitle"
        :type-label="(n) => typeName(n.type)"
        @open="openNode"
      />
    </template>

    <GraphNodeDialog
      v-model:visible="dialogVisible"
      :node="selected"
      :schema="selected ? itemSchema(selected.type) : undefined"
      :title="selected ? nodeTitle(selected) : ''"
      :type-label="selected ? typeName(selected.type) : ''"
      :links="selected && graph ? nodeLinks(graph, selected.id) : []"
      @open="openItem"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { itemApi } from "@/api/client";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import GraphCanvas from "@/components/graph/GraphCanvas.vue";
import GraphNodeDialog from "@/components/graph/GraphNodeDialog.vue";
import GraphNodeList from "@/components/graph/GraphNodeList.vue";
import { useGraphLabels } from "@/composables/useGraphLabels";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import { useAuthStore } from "@/stores/auth";
import { useMetaTypes } from "@/stores/metaTypes";
import type { GraphNode, GraphResponse } from "@/api/types";

const props = defineProps<{ id: string }>();
const router = useRouter();
const auth = useAuthStore();
const metaTypes = useMetaTypes();
const { t } = useI18n();
const { notifyError } = useNotify();
const { itemSchema, typeName, nodeTitle, nodeLinks } = useGraphLabels();

const maxDepth = ref(3);
const graph = shallowRef<GraphResponse | null>(null);
const { loading, error, load } = useLoad(async () => {
  const data = await itemApi.graph(props.id, { max_depth: maxDepth.value });
  return () => {
    graph.value = data;
  };
});

const nodes = computed(() =>
  graph.value ? [graph.value.root, ...graph.value.nodes] : [],
);
const summary = computed(() =>
  t("graph.view.summary", {
    nodes: t("graph.view.nodeCount", nodes.value.length),
    edges: t("graph.view.edgeCount", graph.value?.edges.length ?? 0),
  }),
);

const selected = ref<GraphNode | null>(null);
const dialogVisible = ref(false);
function openNode(n: GraphNode) {
  selected.value = n;
  dialogVisible.value = true;
}
function openItem(id: string) {
  dialogVisible.value = false;
  router.push(`/items/${id}`);
}

onMounted(async () => {
  // Sans les schémas, le graphe se dessine avec les noms techniques et les libellés du serveur.
  await Promise.all([
    metaTypes.loadItemTypes(),
    metaTypes.loadRelationTypes(),
  ]).catch((e) => notifyError(e, t("graph.view.schemasFailed")));
  await load();
});
</script>
