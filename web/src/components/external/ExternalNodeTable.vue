<template>
  <ElTable :data="nodes" size="small" row-key="key">
    <ElTableColumn width="68" align="center">
      <template #header>
        <span class="sr-only">{{ t("admin.external.toImport") }}</span>
      </template>
      <template #default="{ row }">
        <ElCheckbox
          class="justify-center pointer-coarse:min-w-11"
          :model-value="selected.has((row as ExternalNode).key)"
          :aria-label="
            t('admin.external.importIt', { name: label(row as ExternalNode) })
          "
          @change="(v) => emit('toggle', (row as ExternalNode).key, !!v)"
        />
      </template>
    </ElTableColumn>
    <ElTableColumn
      :label="t('admin.external.item')"
      :min-width="isMobile ? 120 : 200"
    >
      <template #default="{ row }">
        <!-- Rang porté par le lien au parent (épisode, piste), ou numéros dans une collection d'éditeur. -->
        <span
          v-if="rank(row as ExternalNode)"
          class="mr-2 font-mono text-xs text-muted"
          data-test="node-rank"
          >#{{ rank(row as ExternalNode) }}</span
        >
        <span class="font-medium">{{ label(row as ExternalNode) }}</span>
        <span
          v-if="relationText(row as ExternalNode)"
          class="ml-2 text-xs text-muted"
          >{{ relationText(row as ExternalNode) }}</span
        >
        <span
          v-if="isMobile"
          class="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted"
          data-test="node-details"
        >
          {{ typeName((row as ExternalNode).item_type_id) }}
          <ExternalNodeTags
            :node="row as ExternalNode"
            :corrected="(row as ExternalNode).key in overrides"
          />
        </span>
      </template>
    </ElTableColumn>
    <!-- Sur téléphone, type et état passent sous le nom : la ligne tient dans l'écran. -->
    <ElTableColumn
      v-if="!isMobile"
      :label="t('admin.external.type')"
      width="110"
    >
      <template #default="{ row }">
        {{ typeName((row as ExternalNode).item_type_id) }}
      </template>
    </ElTableColumn>
    <ElTableColumn
      v-if="!isMobile"
      :label="t('admin.external.status')"
      width="180"
    >
      <template #default="{ row }">
        <ExternalNodeTags
          :node="row as ExternalNode"
          :corrected="(row as ExternalNode).key in overrides"
        />
      </template>
    </ElTableColumn>
    <ElTableColumn width="68" align="center">
      <template #header>
        <span class="sr-only">{{ t("common.actions") }}</span>
      </template>
      <template #default="{ row }">
        <ElButton
          size="small"
          text
          :aria-label="
            t('admin.external.edit.button', {
              name: label(row as ExternalNode),
            })
          "
          data-test="edit-node"
          @click="emit('edit', row as ExternalNode)"
        >
          <i class="pi pi-pencil" aria-hidden="true"></i>
        </ElButton>
      </template>
    </ElTableColumn>
    <ElTableColumn width="68" align="center">
      <template #header>
        <span class="sr-only">{{ t("admin.external.source") }}</span>
      </template>
      <template #default="{ row }">
        <a
          v-if="(row as ExternalNode).source_url"
          :href="(row as ExternalNode).source_url"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex size-6 items-center justify-center pointer-coarse:size-11"
          :aria-label="t('admin.external.openSource')"
          ><i class="pi pi-external-link" aria-hidden="true"></i
        ></a>
      </template>
    </ElTableColumn>
  </ElTable>
</template>

<script setup lang="ts">
// Lignes d'un aperçu d'import externe : case à cocher, libellé (x-label du type), attributs
// de la relation au parent (rôles d'une personne), type, état face au catalogue, source.
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import ExternalNodeTags from "./ExternalNodeTags.vue";
import { useMetaTypes } from "@/stores/metaTypes";
import {
  fieldValue,
  itemLabel,
  orderedKeys,
  sortRank,
  typeTitle,
} from "@/lib/schema";
import type { Schema } from "@/lib/schema";
import {
  collectionRelations,
  effectiveAttributes,
  parentRelation,
  type Overrides,
} from "@/lib/externalPlan";
import type { ExternalNode, ExternalPlan, ExternalRelation } from "@/api/types";

const props = defineProps<{
  plan: ExternalPlan;
  nodes: ExternalNode[];
  selected: Set<string>;
  /** Corrections faites dans l'aperçu (libellé recalculé, étiquette « corrigé »). */
  overrides: Overrides;
  /** Affiche les attributs de la relation au parent (ex. rôles sur l'œuvre). */
  showRelation?: boolean;
}>();
const emit = defineEmits<{
  toggle: [key: string, on: boolean];
  edit: [node: ExternalNode];
}>();

const isMobile = useMediaQuery(MOBILE_QUERY);
const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();

function itemType(id: string) {
  return metaTypes.itemTypes.find((it) => it.id === id);
}

function typeName(id: string): string {
  return typeTitle(itemType(id), lang.value);
}

function label(node: ExternalNode): string {
  return itemLabel(
    {
      id: node.key,
      attributes: effectiveAttributes(node, props.overrides),
      item_type: itemType(node.item_type_id),
    },
    lang.value,
  );
}

function relationSchema(rel: ExternalRelation): Schema | undefined {
  const rt = metaTypes.relationTypes.find((r) => r.id === rel.relation_type_id);
  return rt?.attributes_schema as Schema | undefined;
}

/** Numéros montrés d'une collection d'éditeur : au-delà, les suivants sont abrégés. */
const MAX_RANKS = 3;

function rank(node: ExternalNode): string {
  if (props.showRelation) return "";
  const parent = parentRelation(props.plan, node);
  const rels =
    node.role === "collection"
      ? collectionRelations(props.plan, node)
      : parent
        ? [parent]
        : [];
  const ranks = rels
    .map((r) => sortRank(relationSchema(r), r.attributes))
    .filter((s) => s !== "");
  const more = ranks.length > MAX_RANKS ? "…" : "";
  return ranks.slice(0, MAX_RANKS).join(", ") + more;
}

function relationText(node: ExternalNode): string {
  if (!props.showRelation) return "";
  const rel = parentRelation(props.plan, node);
  if (!rel) return "";
  const schema = relationSchema(rel);
  return orderedKeys(schema, rel.attributes)
    .map((k) => fieldValue(schema, k, rel.attributes[k], lang.value))
    .filter((s) => s !== "")
    .join(" · ");
}
</script>
