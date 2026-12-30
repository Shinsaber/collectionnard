<template>
  <section
    class="mt-6"
    :aria-labelledby="`${uid}-title`"
    data-test="external-issues"
  >
    <h3 :id="`${uid}-title`" class="mb-1 font-semibold text-ink">
      {{ t("admin.external.issues.title") }}
    </h3>
    <p class="mb-3 text-sm text-muted">
      {{ t("admin.external.issues.intro") }}
    </p>

    <ul class="mb-4 flex flex-col gap-3">
      <li
        v-for="row in rows"
        :key="row.key"
        class="rounded-xl bg-surface p-4 shadow-card"
        data-test="external-issue"
      >
        <p class="wrap-anywhere text-sm font-semibold text-ink">
          <i
            class="pi pi-exclamation-triangle mr-1.5 text-xs text-danger"
            aria-hidden="true"
          ></i>
          <template v-if="row.from && row.to">
            {{ row.from.name }}
            <span class="font-normal text-muted">{{ row.relation }}</span>
            <i class="pi pi-arrow-right mx-1.5 text-xs" aria-hidden="true"></i>
            {{ row.to.name }}
          </template>
          <template v-else>{{ row.title }}</template>
        </p>
        <ul class="mt-1 text-sm text-ink">
          <li v-for="reason in row.reasons" :key="reason">{{ reason }}</li>
        </ul>
        <p v-if="row.dependents" class="mt-1 text-sm text-muted">
          {{ t("admin.external.issues.dependents", row.dependents) }}
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <ElButton
            v-if="row.node"
            size="small"
            class="ml-0!"
            type="primary"
            :disabled="busy"
            data-test="issue-edit"
            @click="edit(row.node.key)"
            >{{
              t("admin.external.edit.button", { name: row.node.name })
            }}</ElButton
          >
          <ElButton
            v-for="end in row.excludable"
            :key="end.key"
            size="small"
            class="ml-0!"
            :disabled="busy"
            data-test="issue-exclude"
            @click="emit('exclude', end.key)"
            >{{
              t("admin.external.issues.exclude", { name: end.name })
            }}</ElButton
          >
          <ElButton
            v-if="row.focus"
            size="small"
            class="ml-0!"
            text
            :aria-label="
              t('admin.external.issues.showIt', { name: row.focus.name })
            "
            data-test="issue-show"
            @click="show(row.focus.key)"
            >{{ t("admin.external.issues.show") }}</ElButton
          >
        </div>
      </li>
    </ul>
    <p
      v-if="report.errors.length >= MAX_ERRORS"
      class="mb-4 text-sm text-muted"
    >
      {{ t("admin.external.issues.more", { n: MAX_ERRORS }) }}
    </p>

    <!-- La clé : un autre point de départ recentre la vue. -->
    <GraphCanvas
      v-if="view"
      :key="root"
      ref="canvas"
      :graph="view.graph"
      :marks="view.marks"
      :summary="t('admin.external.issues.title')"
      class="h-[70dvh] max-h-140"
      @open="(node) => edit(node.id)"
    />

    <ExternalNodeEditDialog
      v-model:visible="editOpen"
      :node="editing"
      :current="editing ? effectiveAttributes(editing, overrides) : {}"
      :corrected="!!editing && editing.key in overrides"
      @save="(key, attributes) => emit('save', key, attributes)"
      @restore="(key) => emit('restore', key)"
    />
  </section>
</template>

<script setup lang="ts">
// Erreurs d'une simulation d'import externe : ce que chacune touche, pourquoi, de quoi la lever, et où elle se trouve
// dans le graphe des relations.
import { computed, nextTick, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import GraphCanvas from "@/components/graph/GraphCanvas.vue";
import { useFieldErrors } from "@/composables/useSchemaValidation";
import { useLang } from "@/composables/useLang";
import {
  issueRoot,
  locateIssues,
  planGraph,
  type PlanIssue,
} from "@/lib/externalIssues";
import { effectiveAttributes, type Overrides } from "@/lib/externalPlan";
import { labelled } from "@/lib/labelled";
import {
  fieldLabel,
  fieldValue,
  orderedKeys,
  renderLabel,
  typeTitle,
  type Schema,
} from "@/lib/schema";
import { useMetaTypes } from "@/stores/metaTypes";
import ExternalNodeEditDialog from "./ExternalNodeEditDialog.vue";
import type {
  ExternalImportReport,
  ExternalNode,
  ExternalPlan,
} from "@/api/types";

/** Le serveur s'arrête là (`model.MaxImportErrors`). */
const MAX_ERRORS = 100;

const props = defineProps<{
  plan: ExternalPlan;
  selected: string[];
  overrides: Overrides;
  report: ExternalImportReport;
  /** Simulation en cours. */
  busy?: boolean;
}>();
const emit = defineEmits<{
  save: [key: string, attributes: Record<string, unknown>];
  restore: [key: string];
  /** Nœud à décocher. */
  exclude: [key: string];
}>();

const { t } = useI18n();
const { lang } = useLang();
const uid = useId();
const metaTypes = useMetaTypes();
const fieldError = useFieldErrors();

const itemType = (id: string) => metaTypes.itemTypes.find((x) => x.id === id);
const relationType = (id?: string) =>
  metaTypes.relationTypes.find((x) => x.id === id);

/** Nom du nœud, corrections comprises ; sa clé sinon. */
const named = (n: ExternalNode) => ({
  key: n.key,
  name:
    renderLabel(
      itemType(n.item_type_id)?.attributes_schema as Schema | undefined,
      effectiveAttributes(n, props.overrides),
      lang.value,
    ) || n.key,
});

/** « Champ : valeur · problème » de chaque attribut que le schéma refuse. */
function refusedFields(
  schema: Schema | undefined,
  attributes: Record<string, unknown>,
): string[] {
  if (!schema) return [];
  return orderedKeys(schema, attributes).flatMap((k) => {
    const error = fieldError(schema, k, attributes[k]);
    if (!error) return [];
    const value = fieldValue(schema, k, attributes[k], lang.value);
    return [
      labelled(
        fieldLabel(schema, k, lang.value),
        [value, error].filter(Boolean).join(" · "),
      ),
    ];
  });
}

/** Causes dites dans la langue du lecteur ; à défaut, le message technique du serveur. */
function reasonsOf(issue: PlanIssue): string[] {
  const reasons: string[] = [];
  if (issue.node) {
    reasons.push(
      ...refusedFields(
        itemType(issue.node.item_type_id)?.attributes_schema as
          Schema | undefined,
        effectiveAttributes(issue.node, props.overrides),
      ),
    );
  }
  const type = relationType(issue.relation?.relation_type_id);
  if (type && issue.relation && issue.from && issue.to) {
    const from = issue.from.item_type_id;
    const to = issue.to.item_type_id;
    const title = (id: string) => typeTitle(itemType(id), lang.value);
    if (!(type.source_item_type_ids ?? [from]).includes(from))
      reasons.push(
        t("admin.external.issues.sourceType", { type: title(from) }),
      );
    if (!(type.target_item_type_ids ?? [to]).includes(to))
      reasons.push(t("admin.external.issues.targetType", { type: title(to) }));
    const schema = type.attributes_schema as Schema | undefined;
    reasons.push(...refusedFields(schema, issue.relation.attributes));
  }
  return reasons.length > 0
    ? reasons
    : [t("admin.external.issues.technical", { message: issue.error.message })];
}

const issues = computed(() => locateIssues(props.plan, props.report));
const rows = computed(() =>
  issues.value.map((issue) => {
    const node = issue.node && named(issue.node);
    const from = issue.from && named(issue.from);
    const to = issue.to && named(issue.to);
    return {
      key: issue.key,
      node,
      from,
      to,
      relation: typeTitle(
        relationType(issue.error.relation?.relation_type_id),
        lang.value,
      ),
      title: node
        ? t("admin.external.issues.item", {
            type: typeTitle(itemType(issue.node!.item_type_id), lang.value),
            name: node.name,
          })
        : t("admin.external.issues.other"),
      reasons: reasonsOf(issue),
      dependents: issue.dependents,
      excludable: [node, from, to].filter(
        (n) => n !== undefined && props.selected.includes(n.key),
      ) as { key: string; name: string }[],
      focus: node ?? from ?? to,
    };
  }),
);

// ── Graphe ──────────────────────────────────────────────────────────
const chosenRoot = ref<string>();
const canvas = ref<{ $el: HTMLElement } | null>(null);
/** Graphe recentré sur un item, et amené à l'écran : la liste peut être longue. */
async function show(key: string) {
  chosenRoot.value = key;
  await nextTick();
  canvas.value?.$el.scrollIntoView?.({ block: "nearest" });
}
const root = computed(() =>
  chosenRoot.value && rows.value.some((r) => r.focus?.key === chosenRoot.value)
    ? chosenRoot.value
    : issueRoot(props.plan, props.selected, issues.value),
);
const view = computed(
  () =>
    root.value &&
    planGraph(
      props.plan,
      props.selected,
      props.overrides,
      issues.value,
      root.value,
      (id) => (itemType(id) ?? relationType(id))?.name ?? id,
    ),
);

// ── Correction ──────────────────────────────────────────────────────
const editing = ref<ExternalNode | null>(null);
const editOpen = ref(false);
function edit(key: string) {
  editing.value = props.plan.nodes.find((n) => n.key === key) ?? null;
  editOpen.value = true;
}
</script>
