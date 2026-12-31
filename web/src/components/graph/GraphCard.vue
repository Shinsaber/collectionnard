<template>
  <button
    type="button"
    class="flex overflow-hidden rounded-xl bg-surface text-ink hover:bg-bar"
    :class="
      root
        ? 'flex-col items-center justify-center gap-3 px-4 text-center shadow-raised ring-2 ring-accent'
        : [
            'items-center gap-3 px-2.5 text-left',
            problem ? 'ring-2 ring-danger' : 'shadow-card',
          ]
    "
    data-test="graph-card"
  >
    <ItemCover
      :item="{ attributes: node.attributes, item_type: itemType }"
      :label="title"
      :width="root ? 96 : 44"
      class="self-center!"
    />
    <span class="flex min-w-0 flex-col" :class="root ? 'w-full' : 'flex-1'">
      <span
        class="wrap-anywhere"
        :class="
          root
            ? 'line-clamp-2 text-base/5 font-extrabold'
            : [
                'text-sm/[1.15rem] font-semibold',
                details || problem ? 'line-clamp-1' : 'line-clamp-2',
              ]
        "
        :title="title"
        >{{ title }}</span
      >
      <span class="mt-0.5 truncate font-mono text-[11px] uppercase text-muted"
        ><span v-if="rank" class="text-xs font-medium text-link">{{
          rank
        }}</span
        >{{ rank ? " " : "" }}{{ typeName }}</span
      >
      <span
        v-if="problem"
        class="truncate text-xs font-semibold text-danger"
        data-test="graph-problem"
        ><i
          class="pi pi-exclamation-triangle text-[11px]"
          aria-hidden="true"
        ></i
        >{{ " " }}{{ problem }}</span
      >
      <span
        v-else-if="details"
        class="truncate text-xs text-muted"
        :title="details"
        >{{ details }}</span
      >
    </span>
  </button>
</template>

<script setup lang="ts">
// Fiche d'un item dans le graphe : couverture, titre, type, et ce que dit la relation qui l'y amène.
import { computed } from "vue";
import ItemCover from "@/components/item/ItemCover.vue";
import type { GraphNode } from "@/api/types";
import type { Schema } from "@/lib/schema";

const props = defineProps<{
  node: GraphNode;
  schema?: Schema;
  title: string;
  typeName: string;
  /** Rang et attributs de la relation, "" sans aucun. */
  rank?: string;
  details?: string;
  /** Ce qui ne va pas : dit à la place des attributs de la relation. */
  problem?: string;
  /** Item de départ : en grand. */
  root?: boolean;
}>();
const itemType = computed(() => ({ attributes_schema: props.schema }));
</script>
