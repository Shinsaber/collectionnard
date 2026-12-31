<template>
  <ElDialog
    :model-value="visible"
    :title="title"
    width="34rem"
    @update:model-value="$emit('update:visible', $event)"
  >
    <div v-if="node" class="flex flex-col gap-4">
      <div class="flex items-center gap-2">
        <ElTag type="info" size="small">{{ typeLabel || node.type }}</ElTag>
        <span v-if="node.depth === 0" class="text-xs text-muted">{{
          t("graph.nodeDialog.root")
        }}</span>
      </div>

      <div v-if="image" class="flex justify-center">
        <img
          :src="image"
          :alt="title"
          class="max-h-48 rounded-lg shadow-sm object-contain"
        />
      </div>

      <dl class="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
        <div v-for="attr in attributes" :key="attr.key" class="flex flex-col">
          <dt class="text-muted text-xs">
            {{ attr.label }}
          </dt>
          <dd>{{ attr.text }}</dd>
        </div>
      </dl>

      <section v-if="links?.length" data-test="graph-node-links">
        <h3
          class="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-muted"
        >
          {{ t("graph.nodeDialog.relations") }}
        </h3>
        <ul class="flex flex-col gap-1.5 text-sm">
          <li v-for="link in links" :key="link.key" class="flex gap-2">
            <i
              class="pi mt-1 text-xs text-muted"
              :class="link.outgoing ? 'pi-arrow-right' : 'pi-arrow-left'"
              aria-hidden="true"
            ></i>
            <span class="sr-only">{{
              link.outgoing
                ? t("items.relations.fromHere")
                : t("items.relations.toHere")
            }}</span>
            {{ " " }}
            <span class="min-w-0">
              <span class="text-muted">{{ link.relation }}</span>
              {{ " " }}<span class="font-semibold">{{ link.title }}</span>
              <span v-if="link.details" class="text-muted">
                · {{ link.details }}</span
              >
            </span>
          </li>
        </ul>
      </section>
    </div>

    <template #footer>
      <ElButton text @click="$emit('update:visible', false)">{{
        t("common.close")
      }}</ElButton>
      <ElButton type="primary" @click="$emit('open', node!.id)">
        <i class="pi pi-external-link mr-2" aria-hidden="true"></i>
        {{ t("graph.nodeDialog.openItem") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import {
  defaultImage,
  fieldLabel,
  fieldValue,
  isImageGallery,
  orderedKeys,
  type Schema,
} from "@/lib/schema";
import type { NodeLink } from "@/composables/useGraphLabels";
import type { GraphNode } from "@/api/types";

// Détail d'un nœud du graphe : image par défaut et attributs (hors galeries),
// libellés via les x-labels du schéma de l'ItemType ; `typeLabel` = nom affiché du type.
const props = defineProps<{
  visible: boolean;
  node: GraphNode | null;
  schema: Schema | undefined;
  title: string;
  typeLabel?: string;
  /** Relations du nœud avec les autres nœuds du graphe, toutes, même celles que le dessin ne nomme pas. */
  links?: NodeLink[];
}>();

defineEmits<{
  "update:visible": [value: boolean];
  open: [itemId: string];
}>();

const { lang } = useLang();
const { t } = useI18n();

const image = computed(() =>
  props.node ? defaultImage(props.schema, props.node.attributes) : "",
);

const attributes = computed(() => {
  if (!props.node) return [];
  const attrs = props.node.attributes;
  return orderedKeys(props.schema, attrs)
    .filter((k) => k in attrs && !isImageGallery(props.schema, k))
    .map((k) => {
      const value = attrs[k];
      let text = fieldValue(props.schema, k, value, lang.value);
      if (text === "" && value != null && typeof value === "object") {
        text = JSON.stringify(value);
      }
      return {
        key: k,
        label: fieldLabel(props.schema, k, lang.value),
        text: text || "—",
      };
    });
});
</script>
