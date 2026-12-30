<template>
  <section class="flex flex-col gap-2.5" data-test="proposal-relations">
    <h3 class="font-bold">
      {{ t("proposals.relations", { n: relations.length }) }}
    </h3>
    <ul class="flex flex-col gap-2.5">
      <li
        v-for="r in relations"
        :key="r.id"
        class="flex flex-col gap-2 rounded-2xl bg-surface p-4 shadow-card"
        data-test="proposal-relation"
      >
        <span
          class="self-start rounded-full bg-soft px-2 py-0.5 font-mono text-[11px] uppercase"
          >{{
            before(r) ? t("proposals.updated") : t("proposals.newRelation")
          }}
          · {{ typeTitle(typeOf(r), lang) || t("history.relation") }}</span
        >
        <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <template
            v-for="(id, idx) in [r.source_item_id, r.target_item_id]"
            :key="id"
          >
            <span v-if="idx" aria-hidden="true">→</span>
            <RouterLink
              v-if="exists(id)"
              :to="`/items/${id}`"
              class="inline-flex min-h-6 items-center pointer-coarse:min-h-11 font-semibold text-link"
              >{{ name(id) }}</RouterLink
            >
            <span v-else class="font-semibold">{{ name(id) }}</span>
          </template>
        </p>
        <dl
          v-if="changes(r).length"
          class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm"
        >
          <template v-for="c in changes(r)" :key="c.key">
            <dt class="text-muted">
              {{ fieldLabel(schemaOf(r), c.key, lang, "pretty") }}
            </dt>
            <dd class="min-w-0 break-words">
              <template v-if="before(r)">
                <del class="text-muted">{{ show(r, c.key, c.before) }}</del>
                →
              </template>
              <ins class="no-underline">{{ show(r, c.key, c.after) }}</ins>
            </dd>
          </template>
        </dl>
        <p v-else-if="before(r)" class="text-sm text-muted">
          {{ t("proposals.noChange") }}
        </p>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
// Relations d'une proposition : leur type, leurs deux bouts et leurs attributs. Le relecteur accepte ce qu'il lit :
// un nombre de relations ne suffit pas (audit S-031).
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { useMetaTypes } from "@/stores/metaTypes";
import { changedFields } from "@/lib/history";
import {
  fieldLabel,
  fieldValue,
  itemLabel,
  typeTitle,
  type Schema,
} from "@/lib/schema";
import type {
  PayloadRelation,
  Proposal,
  ProposalItemRef,
  ProposalPayload,
} from "@/api/types";

const props = defineProps<{
  payload: ProposalPayload;
  relations: PayloadRelation[];
  base?: Proposal["base"];
  /** Fiches du catalogue reliées sans être modifiées. */
  linked?: ProposalItemRef[];
}>();
const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();

function typeOf(r: PayloadRelation) {
  return metaTypes.relationTypes.find((rt) => rt.id === r.relation_type_id);
}
function schemaOf(r: PayloadRelation): Schema | undefined {
  return typeOf(r)?.attributes_schema as Schema | undefined;
}
function before(r: PayloadRelation) {
  return props.base?.relations?.[r.id];
}
function changes(r: PayloadRelation) {
  return changedFields(before(r) ?? null, r.attributes ?? {});
}
function show(r: PayloadRelation, key: string, v: unknown): string {
  if (v === undefined || v === null) return "—";
  return fieldValue(schemaOf(r), key, v, lang.value) || "—";
}
function linkedItem(id: string) {
  return props.linked?.find((l) => l.id === id);
}
function exists(id: string): boolean {
  return !!linkedItem(id) || !!props.base?.items?.[id];
}
function name(id: string): string {
  const item = props.payload.items?.find((it) => it.id === id);
  if (item)
    return itemLabel(
      {
        ...item,
        item_type: metaTypes.itemTypes.find(
          (it) => it.id === item.item_type_id,
        ),
      },
      lang.value,
    );
  return linkedItem(id)?.label || t("history.otherItem");
}
</script>
