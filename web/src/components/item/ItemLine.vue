<template>
  <!-- Un item dans une liste : vignette, titre, type dessous, puis les détails propres à la page (slot).
       `top` : le texte part du haut de la vignette, pour une carte aux détails nombreux. -->
  <div class="flex min-w-0 flex-1 items-center gap-3">
    <ItemCover v-if="item" :item="item" :label="title" :width="width" />
    <div
      class="flex min-w-0 flex-1 flex-col gap-1"
      :class="{ 'self-start': top }"
    >
      <ItemTitle
        v-if="title"
        :class="{ 'justify-start!': top }"
        :label="title"
        :type="typeName"
        :to="to"
      />
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useLang } from "@/composables/useLang";
import { itemLabel, typeTitle } from "@/lib/schema";
import ItemCover from "./ItemCover.vue";
import ItemTitle from "./ItemTitle.vue";
import type { Item } from "@/api/types";

const props = withDefaults(
  defineProps<{
    /** Absent : pas de vignette ; `label` porte alors le titre. */
    item?: Item | null;
    /** Titre déjà calculé par la page ; à défaut, le libellé de l'item. */
    label?: string;
    /** Adresse de la fiche ; absente quand la ligne entière est déjà un lien ou un choix. */
    to?: string;
    width?: number;
    top?: boolean;
    /** Sans le type, quand la page l'a déjà dit pour toute la liste. */
    untyped?: boolean;
  }>(),
  { item: undefined, label: undefined, to: undefined, width: 40 },
);
const { lang } = useLang();

const title = computed(
  () => props.label ?? (props.item ? itemLabel(props.item, lang.value) : ""),
);
const typeName = computed(() =>
  props.untyped
    ? undefined
    : typeTitle(props.item?.item_type, lang.value) || "?",
);
</script>
