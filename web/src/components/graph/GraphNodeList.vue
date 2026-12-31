<template>
  <!-- Les nœuds d'un graphe, par profondeur, au clavier comme au lecteur d'écran : chacun ouvre son détail , même
       replié dans le dessin (audit U-033). -->
  <details class="mt-5" data-test="graph-nodes">
    <summary
      class="cursor-pointer font-semibold text-link pointer-coarse:min-h-11"
    >
      {{ t("graph.view.nodes", { n: nodes.length }) }}
    </summary>
    <div class="mt-3 flex flex-col gap-4">
      <section
        v-for="[depth, group] in byDepth"
        :key="depth"
        data-test="graph-depth"
      >
        <h3 class="mb-2 font-mono text-xs uppercase tracking-wider text-muted">
          {{
            depth === 0
              ? t("graph.view.root")
              : t("graph.view.atDepth", { n: depth })
          }}
        </h3>
        <ul class="flex flex-wrap gap-2">
          <li v-for="n in group" :key="n.id">
            <button
              type="button"
              class="flex min-h-9 flex-col items-start rounded-xl bg-surface px-3 py-1.5 text-left shadow-card pointer-coarse:min-h-11"
              data-test="graph-node"
              @click="emit('open', n)"
            >
              <span class="text-sm font-semibold">{{ label(n) }}</span>
              <span class="font-mono text-xs uppercase text-muted">{{
                typeLabel(n)
              }}</span>
            </button>
          </li>
        </ul>
      </section>
      <TextLink
        :to="`/items/${rootId}`"
        class="self-start font-semibold"
        data-test="graph-relations-link"
        >{{ t("graph.view.relationsLink") }}</TextLink
      >
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import TextLink from "@/components/common/TextLink.vue";
import type { GraphNode } from "@/api/types";

const props = defineProps<{
  /** Point de départ du graphe (profondeur 0), puis les autres nœuds. */
  rootId: string;
  nodes: GraphNode[];
  label: (n: GraphNode) => string;
  typeLabel: (n: GraphNode) => string;
}>();
const emit = defineEmits<{ open: [node: GraphNode] }>();
const { t } = useI18n();

const byDepth = computed(() => {
  const groups = new Map<number, GraphNode[]>();
  for (const n of props.nodes) {
    // Négative vers les parents : la liste dit la distance.
    const d = n.id === props.rootId ? 0 : Math.max(1, Math.abs(n.depth));
    groups.set(d, [...(groups.get(d) ?? []), n]);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b);
});
</script>
