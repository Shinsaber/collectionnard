<template>
  <section class="flex flex-col gap-3" data-test="proposal-changes">
    <h2 class="text-lg font-extrabold tracking-tight">
      {{ t("proposals.changes") }}
    </h2>
    <!-- Une seule relation se lit aussi bien dans la liste. -->
    <ProposalGraph
      v-if="(payload.relations?.length ?? 0) > 1"
      :payload="payload"
      :base="base"
      :linked="linked"
      @open="open"
    />
    <ul ref="entries" class="flex flex-col gap-2.5">
      <li
        v-for="(it, idx) in payload.items ?? []"
        :key="it.id"
        tabindex="-1"
        class="flex scroll-mt-20 flex-col gap-2 rounded-2xl bg-surface p-4 shadow-card"
        data-test="proposal-item"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="rounded-full bg-soft px-2 py-0.5 font-mono text-[11px] uppercase"
            >{{
              base?.items?.[it.id]
                ? t("proposals.updated")
                : t("proposals.created")
            }}
            · {{ typeTitle(typeOf(it.item_type_id), lang) }}</span
          >
          <RouterLink
            v-if="base?.items?.[it.id]"
            :to="`/items/${it.id}`"
            class="inline-flex min-h-6 items-center pointer-coarse:min-h-11 font-bold text-link"
            >{{ label(it) }}</RouterLink
          >
          <span v-else class="font-bold">{{ label(it) }}</span>
          <ElButton
            v-if="editable"
            text
            size="small"
            class="ml-auto"
            :data-test="`edit-entry-${idx}`"
            @click="edit(idx)"
          >
            <i class="pi pi-pencil mr-1" aria-hidden="true"></i>
            {{ t("proposals.editEntry") }}
          </ElButton>
        </div>
        <dl
          v-if="changes(it).length || tags(it)"
          class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm"
        >
          <template v-for="c in changes(it)" :key="c.key">
            <dt class="text-muted">
              {{ fieldLabel(schemaOf(it), c.key, lang, "pretty") }}
            </dt>
            <dd class="min-w-0 break-words">
              <template v-if="base?.items?.[it.id]">
                <del class="text-muted">{{ show(it, c.key, c.before) }}</del>
                →
              </template>
              <ins class="no-underline">{{ show(it, c.key, c.after) }}</ins>
            </dd>
          </template>
          <template v-if="tags(it)">
            <dt class="text-muted">{{ t("items.editDialog.tags") }}</dt>
            <dd class="min-w-0 break-words" data-test="proposal-tags">
              <template v-if="base?.items?.[it.id]">
                <del class="text-muted">{{ list(tags(it)!.before) }}</del>
                →
              </template>
              <ins class="no-underline">{{ list(tags(it)!.after) }}</ins>
            </dd>
          </template>
        </dl>
        <p v-else class="text-sm text-muted">{{ t("proposals.noChange") }}</p>
      </li>
    </ul>
    <ProposalRelations
      v-if="payload.relations?.length"
      :payload="payload"
      :relations="payload.relations"
      :base="base"
      :linked="linked"
    />

    <ElDialog
      v-model="dialog"
      :title="t('proposals.editEntry')"
      width="34rem"
      :before-close="guard.beforeClose"
    >
      <DynamicForm
        v-if="editing !== null && editSchema"
        ref="formRef"
        v-model="draft"
        :schema="editSchema"
      />
      <template #footer>
        <ElButton text @click="guard.close()">{{
          t("common.cancel")
        }}</ElButton>
        <ElButton type="primary" @click="apply">{{
          t("common.save")
        }}</ElButton>
      </template>
    </ElDialog>
  </section>
</template>

<script setup lang="ts">
// Changements d'une proposition `catalog` : items créés ou modifiés (différences avec l'instantané de
// départ, étiquettes comprises), relations ; correction d'un item avant envoi (auteur) ou avant acceptation (modérateur).
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useLang } from "@/composables/useLang";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useDirty } from "@/composables/useDirty";
import { prefersReducedMotion } from "@/composables/useMediaQuery";
import { useMetaTypes } from "@/stores/metaTypes";
import {
  fieldLabel,
  fieldValue,
  itemLabel,
  typeTitle,
  type Schema,
} from "@/lib/schema";
import { changedFields } from "@/lib/history";
import { tagsChange } from "@/lib/proposals";
import DynamicForm from "@/components/common/DynamicForm.vue";
import ProposalGraph from "./ProposalGraph.vue";
import ProposalRelations from "./ProposalRelations.vue";
import type {
  PayloadItem,
  Proposal,
  ProposalItemRef,
  ProposalPayload,
} from "@/api/types";

const props = defineProps<{
  payload: ProposalPayload;
  base?: Proposal["base"];
  linked?: ProposalItemRef[];
  editable?: boolean;
}>();
const emit = defineEmits<{ "update:payload": [value: ProposalPayload] }>();
const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();
const router = useRouter();

function typeOf(id: string) {
  return metaTypes.itemTypes.find((it) => it.id === id);
}
function schemaOf(it: PayloadItem): Schema | undefined {
  return typeOf(it.item_type_id)?.attributes_schema as Schema | undefined;
}
function label(it: PayloadItem): string {
  return itemLabel({ ...it, item_type: typeOf(it.item_type_id) }, lang.value);
}
function changes(it: PayloadItem) {
  return changedFields(props.base?.items?.[it.id] ?? null, it.attributes);
}
function tags(it: PayloadItem) {
  return tagsChange(it, props.base);
}
function list(names: string[]): string {
  return names.join(", ") || "—";
}
function show(it: PayloadItem, key: string, v: unknown): string {
  if (v === undefined || v === null) return "—";
  return fieldValue(schemaOf(it), key, v, lang.value) || "—";
}

// ── Fiche du graphe : le détail de l'item proposé, plus bas ; sinon sa page au catalogue ──
const entries = ref<HTMLElement | null>(null);
function open(id: string) {
  const idx = (props.payload.items ?? []).findIndex((it) => it.id === id);
  if (idx < 0) return void router.push(`/items/${id}`);
  const entry = entries.value!.children[idx] as HTMLElement;
  entry.focus({ preventScroll: true });
  entry.scrollIntoView?.({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
}

const dialog = ref(false);
const editing = ref<number | null>(null);
const draft = ref<Record<string, unknown>>({});

// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const { dirty, markClean } = useDirty(() => draft.value);
const guard = useCloseGuard(
  () => dirty.value,
  () => (dialog.value = false),
);
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const editSchema = computed(() => {
  const it =
    editing.value === null ? null : props.payload.items?.[editing.value];
  return it ? schemaOf(it) : undefined;
});

function edit(idx: number) {
  editing.value = idx;
  draft.value = { ...(props.payload.items?.[idx]?.attributes ?? {}) };
  markClean();
  dialog.value = true;
}

function apply() {
  if (formRef.value && !formRef.value.validate()) return;
  const items = [...(props.payload.items ?? [])];
  items[editing.value!] = {
    ...items[editing.value!]!,
    attributes: draft.value,
  };
  emit("update:payload", { ...props.payload, items });
  dialog.value = false;
}
</script>
