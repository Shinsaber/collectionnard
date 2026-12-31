<template>
  <!-- Relations d'un item, groupées par type ; sous-relations dépliables (récursif). -->
  <div class="flex flex-col" :class="nested ? 'gap-2.5' : 'gap-5'">
    <!-- Sous-relations : chaque groupe dans son propre bloc (fond doux), pour bien délimiter les ensembles. -->
    <div
      v-for="group in groups"
      :key="group.typeId"
      class="flex flex-col"
      :class="nested ? ['gap-1 rounded-xl px-2 pt-2 pb-1', nestedBg] : 'gap-2'"
      data-test="relation-group"
    >
      <div class="flex items-center gap-2 px-1">
        <h3
          class="font-mono text-[11px] font-medium uppercase tracking-wider text-muted"
        >
          {{ group.title }} · {{ group.relations.length }}
        </h3>
        <RouterLink
          :to="{
            path: '/items',
            query: {
              related_to: contextItemId,
              relation_type_id: group.typeId,
            },
          }"
          class="flex size-7 items-center justify-center rounded-md text-muted hover:bg-soft hover:text-link pointer-coarse:size-11"
          :title="t('items.search.relatedItems')"
          :aria-label="t('items.search.relatedItems')"
          ><i class="pi pi-list text-xs" aria-hidden="true"></i
        ></RouterLink>
      </div>

      <ul
        :class="
          nested ? '' : 'overflow-hidden rounded-2xl bg-surface shadow-card'
        "
      >
        <li
          v-for="rel in group.relations"
          :key="rel.id"
          class="border-b border-line last:border-b-0"
        >
          <div
            class="group/rel flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 sm:flex-nowrap"
          >
            <!-- Sens du lien : sortant → / entrant ← -->
            <svg
              class="size-4 shrink-0 text-muted"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="2" y1="8" x2="14" y2="8" />
              <polyline v-if="isOutgoing(rel)" points="10,4 14,8 10,12" />
              <polyline v-else points="6,4 2,8 6,12" />
            </svg>
            <!-- Le sens, dit aussi en mots : parent et enfants se mêlent dans un groupe (audit U-035). -->
            <span class="sr-only">{{
              isOutgoing(rel)
                ? t("items.relations.fromHere")
                : t("items.relations.toHere")
            }}</span>

            <span
              v-if="rankOf(rel)"
              class="shrink-0 font-mono text-xs font-medium text-link"
              :title="rankTitle(rel)"
              >#{{ rankOf(rel) }}</span
            >

            <!-- Vignette de l'item lié (retours v0.4.0) : image par défaut, sinon initiales. -->
            <ItemCover
              v-if="linkedItem(rel)"
              :item="linkedItem(rel)!"
              :label="linkedLabel(rel)"
              :width="30"
            />

            <!-- Le type est dans le lien : seul, un titre d'une ligne laissait un vide pour atteindre 44 px au toucher. -->
            <RouterLink
              :to="`/items/${linkedId(rel)}`"
              class="group/link flex min-w-0 flex-1 flex-col justify-center pointer-coarse:min-h-11"
            >
              <span
                class="line-clamp-2 break-words text-[15px] font-semibold text-ink group-hover/link:text-link"
                >{{ linkedLabel(rel) }}</span
              >
              <span class="font-mono text-[11px] uppercase text-muted">{{
                linkedTypeName(rel)
              }}</span>
            </RouterLink>

            <!-- Mobile : sous le titre (comme les attributs) pour ne pas le tronquer. -->
            <div
              v-if="collectedIn.get(linkedId(rel))"
              class="order-last flex w-full pl-7 sm:order-none sm:w-auto sm:pl-0"
            >
              <RelationCollectionsBadge
                :collections="collectedIn.get(linkedId(rel))!"
              />
            </div>

            <div
              v-if="Object.keys(displayAttrs(rel)).length"
              class="order-last flex w-full flex-wrap gap-1.5 pl-7 sm:order-none sm:w-auto sm:justify-end sm:pl-0"
            >
              <span
                v-for="(val, key) in displayAttrs(rel)"
                :key="String(key)"
                class="rounded-full bg-soft px-2 py-0.5 text-xs"
              >
                {{
                  t("common.labelled", {
                    label: attrLabel(rel, String(key)),
                    value: attrValue(rel, String(key), val),
                  })
                }}
              </span>
            </div>

            <div class="flex shrink-0 gap-0.5">
              <ElButton
                text
                circle
                :title="t('items.relations.subRelations')"
                :aria-label="
                  expanded.has(rel.id)
                    ? t('items.relations.collapse')
                    : t('items.relations.expand')
                "
                :aria-expanded="expanded.has(rel.id)"
                @click.stop="toggle(rel)"
              >
                <i
                  :class="
                    expanded.has(rel.id)
                      ? 'pi pi-chevron-up'
                      : 'pi pi-chevron-down'
                  "
                  aria-hidden="true"
                ></i>
              </ElButton>
              <!-- Modifier et supprimer dans un menu (retours v0.4.0) : deux boutons tenaient trop de place sur mobile. -->
              <ElDropdown
                v-if="showDelete"
                trigger="click"
                class="self-center"
                @command="
                  (cmd: 'edit' | 'delete') =>
                    cmd === 'edit' ? $emit('edit', rel) : $emit('delete', rel)
                "
              >
                <button
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md text-muted hover:bg-soft hover:text-ink pointer-coarse:size-11"
                  :aria-label="t('items.relations.moreActions')"
                  data-test="relation-more"
                >
                  <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                </button>
                <template #dropdown>
                  <ElDropdownMenu>
                    <ElDropdownItem command="edit">
                      <i class="pi pi-pencil mr-2" aria-hidden="true"></i>
                      {{ t("items.relations.editRelation") }}
                    </ElDropdownItem>
                    <ElDropdownItem command="delete" class="text-danger!">
                      <i class="pi pi-trash mr-2" aria-hidden="true"></i>
                      {{ t("items.relations.deleteRelation") }}
                    </ElDropdownItem>
                  </ElDropdownMenu>
                </template>
              </ElDropdown>
            </div>
          </div>

          <!-- Sous-relations (récursif) -->
          <div
            v-if="expanded.has(rel.id)"
            class="mb-2.5 ml-5 border-l-2 border-dash pl-3 sm:ml-9"
          >
            <p v-if="loading.has(rel.id)" class="py-2 text-xs text-muted">
              <i class="pi pi-spin pi-spinner mr-1" aria-hidden="true"></i>
              {{ t("common.loading") }}
            </p>
            <LoadError
              v-else-if="errors[rel.id]"
              inset
              :error="errors[rel.id]"
              @retry="read(rel)"
            />
            <p
              v-else-if="!children[rel.id]?.length"
              class="py-2 text-xs italic text-muted"
            >
              {{ t("items.relations.noSubRelations") }}
            </p>
            <RelationTree
              v-else
              nested
              :relations="children[rel.id] ?? []"
              :context-item-id="linkedId(rel)"
              :show-delete="false"
              :max-depth="maxDepth - 1"
            />
            <p
              v-if="more[rel.id]"
              class="py-1 text-xs"
              data-test="sub-relations-more"
            >
              <RouterLink :to="`/items/${linkedId(rel)}`" class="text-link">{{
                t("items.relations.more", { n: more[rel.id] })
              }}</RouterLink>
            </p>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useLang } from "@/composables/useLang";
import { useLatest } from "@/composables/useLatest";
import { useNotify } from "@/composables/useNotify";
import { useSubRelations } from "@/composables/useSubRelations";
import {
  compareRank,
  fieldLabel,
  fieldValue,
  itemLabel as renderItemLabel,
  orderedKeys,
  sortKeys,
  sortRank,
  typeTitle,
  type Schema,
} from "@/lib/schema";
import LoadError from "@/components/common/LoadError.vue";
import ItemCover from "./ItemCover.vue";
import RelationCollectionsBadge from "./RelationCollectionsBadge.vue";
import type { RelatedCollection, Item, ItemRelation } from "@/api/types";

const props = withDefaults(
  defineProps<{
    relations: ItemRelation[];
    contextItemId: string;
    showDelete?: boolean;
    maxDepth?: number;
    /** Sous-relations : lignes sans fiche ni ombre, à l'intérieur de la relation parente. */
    nested?: boolean;
  }>(),
  { showDelete: true, maxDepth: 5, nested: false },
);

/** Fonds alternés selon la profondeur : un groupe imbriqué ne se confond jamais avec son parent. */
const nestedBg = computed(() =>
  props.maxDepth % 2 === 0 ? "bg-soft" : "bg-surface",
);

defineEmits<{
  delete: [rel: ItemRelation];
  edit: [rel: ItemRelation];
}>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
// Sous-relations dépliées à la demande, avec ce qui dépasse la page (composables/useSubRelations).
const sub = useSubRelations({
  contextItemId: () => props.contextItemId,
  linkedId: (rel) => linkedId(rel),
  maxDepth: () => props.maxDepth,
});
const { expanded, loading, errors, children, more, toggle, read } = sub;

// Items liés présents dans mes collections (pastille) : une requête par niveau affiché, relancée
// quand la liste change (relation ajoutée ou supprimée).
const collectedIn = ref(new Map<string, RelatedCollection[]>());
const beginCollected = useLatest();
watch(
  [() => props.contextItemId, () => props.relations] as const,
  async ([id]) => {
    const isLast = beginCollected();
    try {
      const rows = await itemApi.relatedCollections(id);
      if (!isLast()) return;
      collectedIn.value = new Map(rows.map((r) => [r.item_id, r.collections]));
    } catch (e) {
      if (isLast()) notifyError(e, t("items.relations.collectionsUnavailable"));
    }
  },
  { immediate: true },
);

function isOutgoing(rel: ItemRelation): boolean {
  return rel.source_item_id === props.contextItemId;
}

function linkedId(rel: ItemRelation): string {
  return isOutgoing(rel) ? rel.target_item_id : rel.source_item_id;
}

function linkedItem(rel: ItemRelation): Item | undefined {
  return isOutgoing(rel) ? rel.target_item : rel.source_item;
}

function linkedTypeName(rel: ItemRelation): string {
  const linked = isOutgoing(rel) ? rel.target_item : rel.source_item;
  return typeTitle(linked?.item_type, lang.value) || "?";
}

function linkedLabel(rel: ItemRelation): string {
  const linked = isOutgoing(rel) ? rel.target_item : rel.source_item;
  if (!linked) return "?";
  return computeLabel(linked);
}

function computeLabel(i: Item): string {
  return renderItemLabel(i, lang.value);
}

function relSchema(rel: ItemRelation): Schema | undefined {
  return rel.relation_type?.attributes_schema as Schema | undefined;
}

// Rang d'une relation : les clés de `x-sort` de son type (audit C-008), affichées en badge.
function rankOf(rel: ItemRelation): string {
  return sortRank(relSchema(rel), rel.attributes);
}

/** « Disque · Piste » : ce que le badge numérote. */
function rankTitle(rel: ItemRelation): string {
  return sortKeys(relSchema(rel))
    .map((k) => fieldLabel(relSchema(rel), k, lang.value))
    .join(" · ");
}

function displayAttrs(rel: ItemRelation): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const ranked = sortKeys(relSchema(rel));
  for (const k of orderedKeys(relSchema(rel), rel.attributes)) {
    if (ranked.includes(k) || !(k in (rel.attributes ?? {}))) continue;
    result[k] = rel.attributes[k];
  }
  return result;
}

function attrLabel(rel: ItemRelation, key: string): string {
  return fieldLabel(relSchema(rel), key, lang.value);
}

function attrValue(rel: ItemRelation, key: string, value: unknown): string {
  return fieldValue(relSchema(rel), key, value, lang.value);
}

const sortedRelations = computed(() => {
  return [...props.relations].sort((a, b) => {
    // 1. Group by relation type name
    const rtA = a.relation_type?.name ?? "";
    const rtB = b.relation_type?.name ?? "";
    const rtCmp = rtA.localeCompare(rtB);
    if (rtCmp !== 0) return rtCmp;
    // 2. Then by rank (x-sort of the type), then by creation, as the server does
    const rank = compareRank(relSchema(a), a.attributes, b.attributes);
    if (rank !== 0) return rank;
    return a.created_at.localeCompare(b.created_at);
  });
});

/** Un groupe par type de relation, dans l'ordre du tri (relations déjà ordonnées dans chacun). */
const groups = computed(() => {
  const byType = new Map<
    string,
    { typeId: string; title: string; relations: ItemRelation[] }
  >();
  for (const rel of sortedRelations.value) {
    let g = byType.get(rel.relation_type_id);
    if (!g) {
      g = {
        typeId: rel.relation_type_id,
        title: typeTitle(rel.relation_type, lang.value) || "?",
        relations: [],
      };
      byType.set(rel.relation_type_id, g);
    }
    g.relations.push(rel);
  }
  return [...byType.values()];
});
</script>
