<template>
  <!-- Vignette d'un item : image par défaut du schéma, sinon initiales sur fond doux.
       self-start : dans une rangée flex, l'étirement en hauteur écraserait le ratio. -->
  <div
    class="relative shrink-0 self-start overflow-hidden bg-soft shadow-cover"
    :class="width >= 96 ? 'rounded-[10px]' : 'rounded-md'"
    :style="{ width: `${width}px`, aspectRatio: ratio }"
  >
    <img
      v-if="src"
      :src="src"
      :alt="alt ?? ''"
      loading="lazy"
      class="size-full object-cover"
    />
    <span
      v-else
      class="absolute inset-0 flex items-end font-mono font-medium uppercase leading-none text-muted"
      :style="{
        fontSize: `${Math.max(10, Math.round(width / 7))}px`,
        padding: `${Math.max(6, Math.round(width / 14))}px`,
      }"
      aria-hidden="true"
      >{{ initials }}</span
    >
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { defaultImage, type Schema } from "@/lib/schema";
import { THUMB_MAX_CSS_WIDTH, thumbUrl } from "@/lib/uploads";
import type { Item } from "@/api/types";

const props = withDefaults(
  defineProps<{
    /** Item, ou nœud d'un graphe complété du schéma de son type. */
    item: Pick<Item, "attributes"> & {
      item_type?: { attributes_schema?: unknown } | null;
    };
    label: string;
    width?: number;
    ratio?: string;
    /** Texte alternatif ; vide par défaut, le libellé étant affiché à côté. */
    alt?: string;
  }>(),
  { width: 40, ratio: "2 / 3", alt: undefined },
);

/** La vignette dans les listes, l'original en grand (audit Q-042). */
const src = computed(() => {
  const url = defaultImage(
    props.item.item_type?.attributes_schema as Schema | undefined,
    props.item.attributes,
  );
  return props.width > THUMB_MAX_CSS_WIDTH ? url : thumbUrl(url);
});

/** Deux premières lettres significatives du titre (« 3. Lost fragment » → « LF »), sans la langue ni la variante qui suivent « · ». */
const initials = computed(() =>
  props.label
    .split(" · ")[0]!
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((w) => w && !/^\d+$/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join(""),
);
</script>
