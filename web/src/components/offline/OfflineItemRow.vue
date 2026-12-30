<template>
  <!-- Item de la copie hors ligne : libellé, type, et chaque collection avec ses attributs. -->
  <li class="flex gap-3 px-3.5 py-3">
    <slot name="cover" />
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <!-- Le type est dans le lien, comme dans RelationTree : 44 px au toucher, sans vide sous le titre. -->
      <component
        :is="linkable ? RouterLink : 'div'"
        :to="linkable ? `/items/${row.item.id}` : undefined"
        class="group/link flex min-w-0 flex-col justify-center"
        :class="{ 'pointer-coarse:min-h-11': linkable }"
      >
        <span
          class="line-clamp-2 break-words text-[15px] font-semibold text-ink"
          :class="{ 'group-hover/link:text-link': linkable }"
          >{{ row.label }}</span
        >
        <span class="font-mono text-[11px] uppercase text-muted">{{
          row.type
        }}</span>
      </component>
      <div
        v-for="e in row.entries"
        :key="e.entry.id ?? e.collection.id"
        class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
      >
        <span
          class="inline-flex items-center gap-1 rounded-full bg-tint px-2 py-0.5 font-semibold text-tint-ink"
        >
          <NavIcon name="collections" :size="12" />
          {{ e.collection.name }}
          <template v-if="(e.entry.quantity ?? 1) > 1">
            · ×{{ e.entry.quantity }}</template
          >
        </span>
        <span
          v-for="key in keysOf(e)"
          :key="key"
          class="rounded-full bg-soft px-2 py-0.5"
        >
          {{
            labelled(
              fieldLabel(schemaOf(e), key, lang),
              fieldValue(schemaOf(e), key, e.entry.attributes[key], lang),
              lang,
            )
          }}
        </span>
      </div>
    </div>
  </li>
</template>

<script setup lang="ts">
import { RouterLink } from "vue-router";
import { useLang } from "@/composables/useLang";
import { labelled } from "@/lib/labelled";
import { fieldLabel, fieldValue, orderedKeys, type Schema } from "@/lib/schema";
import NavIcon from "@/components/layout/NavIcon.vue";
import type { OfflineRow } from "@/lib/offlineSearch";

defineProps<{
  row: OfflineRow;
  /** Lien vers la fiche quand le serveur répond. */
  linkable: boolean;
}>();
const { lang } = useLang();

type Entry = OfflineRow["entries"][number];

function schemaOf(e: Entry): Schema | undefined {
  return e.collectionType?.attributes_schema as Schema | undefined;
}

/** Attributs contextuels renseignés, dans l'ordre du schéma du type de collection. */
function keysOf(e: Entry): string[] {
  return orderedKeys(schemaOf(e), e.entry.attributes).filter(
    (k) => k in e.entry.attributes,
  );
}
</script>
