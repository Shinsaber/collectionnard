<template>
  <!-- Dessin du graphe : panneaux et fiches en HTML, liens en SVG entre les deux (lib/graphLayout). -->
  <div class="flex flex-col rounded-2xl bg-surface shadow-card">
    <div
      ref="viewport"
      role="group"
      :aria-label="summary"
      class="flex min-h-0 flex-1 overflow-auto rounded-t-2xl"
      :class="dragging ? 'cursor-grabbing select-none' : 'cursor-grab'"
      data-test="graph-canvas"
    >
      <div
        ref="content"
        class="relative m-auto shrink-0"
        :style="{
          width: `${layout.width * scale}px`,
          height: `${layout.height * scale}px`,
        }"
      >
        <div
          class="absolute left-0 top-0 origin-top-left"
          :style="{
            width: `${layout.width}px`,
            height: `${layout.height}px`,
            transform: `scale(${scale})`,
          }"
        >
          <div
            v-for="panel in layout.panels"
            :key="panel.group.key"
            class="absolute rounded-2xl bg-soft"
            :style="boxStyle(panel)"
            :data-panel="panel.group.key"
            data-test="graph-panel"
          >
            <h2
              class="truncate px-3 pt-2.5 font-mono text-[11px] font-medium uppercase tracking-wider text-muted"
              :title="relationName(panel.group.relationType)"
            >
              {{ relationName(panel.group.relationType) }} ·
              {{ panel.group.members.length }}
            </h2>
          </div>

          <svg
            class="pointer-events-none absolute inset-0 size-full"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <marker
                v-for="(fill, tone) in TONES"
                :id="`${uid}-${tone}`"
                :key="tone"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="8"
                markerHeight="8"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path d="M0 0L8 4L0 8Z" :class="fill" />
              </marker>
            </defs>
            <g :transform="`translate(${layout.offset.x} ${layout.offset.y})`">
              <path
                v-for="link in links"
                :key="link.key"
                :d="link.path"
                :marker-end="`url(#${uid}-${link.tone})`"
                :stroke-dasharray="link.secondary ? '5 5' : undefined"
                :stroke-width="
                  link.active || link.tone === 'danger' ? 2.5 : 1.5
                "
                :class="[
                  STROKES[link.tone],
                  { 'opacity-30': active && !link.active },
                ]"
                :data-tone="link.tone"
                data-test="graph-link"
              />
            </g>
          </svg>

          <GraphCard
            v-for="card in [layout.root, ...layout.cards]"
            :key="card.node.id"
            :node="card.node"
            :schema="itemSchema(card.node.type)"
            :title="nodeTitle(card.node)"
            :type-name="typeName(card.node.type)"
            :rank="card.edge && edgeRank(card.edge)"
            :details="detailsOf(card)"
            :problem="problem(card)"
            :root="!card.edge"
            class="absolute transition-opacity"
            :class="{ 'opacity-35': related && !related.has(card.node.id) }"
            :style="boxStyle(card)"
            @click="emit('open', card.node)"
            @pointerenter="onEnter($event, card.node.id)"
            @pointerleave="active = ''"
            @focus="onFocus($event, card.node.id)"
            @blur="active = ''"
          />

          <button
            v-for="panel in layout.panels.filter((p) => p.foldable)"
            :key="panel.group.key"
            type="button"
            class="absolute flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-link hover:bg-tint hover:text-tint-ink"
            :style="
              boxStyle({
                x: panel.x + PANEL.padding,
                y: panel.y + panel.height - PANEL.more,
                width: panel.width - 2 * PANEL.padding,
                height: PANEL.more,
              })
            "
            :aria-expanded="!panel.hidden"
            :aria-label="
              labelled(
                foldLabel(panel.hidden),
                relationName(panel.group.relationType),
              )
            "
            data-test="graph-more"
            @click="toggle(panel.group.key)"
          >
            <i
              class="pi text-xs"
              :class="panel.hidden ? 'pi-chevron-down' : 'pi-chevron-up'"
              aria-hidden="true"
            ></i>
            {{ foldLabel(panel.hidden) }}
          </button>
        </div>
      </div>
    </div>

    <div
      class="flex items-center gap-1 border-t border-line px-3 py-1.5"
      data-test="graph-tools"
    >
      <p
        v-if="layout.links.some((l) => l.secondary)"
        class="flex min-w-0 items-center gap-2 text-xs text-muted"
        data-test="graph-secondary"
      >
        <svg
          class="w-7 shrink-0 stroke-(--el-border-color)"
          viewBox="0 0 28 2"
          aria-hidden="true"
        >
          <path d="M0 1H28" stroke-width="2" stroke-dasharray="5 5" />
        </svg>
        {{ t("graph.view.secondary") }}
      </p>
      <span class="flex-1"></span>
      <button
        v-for="tool in tools"
        :key="tool.icon"
        type="button"
        class="flex size-9 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-tint hover:text-tint-ink disabled:text-muted disabled:opacity-50 pointer-coarse:size-11"
        :title="tool.label"
        :aria-label="tool.label"
        :disabled="tool.disabled"
        @click="tool.run"
      >
        <i class="pi" :class="tool.icon" aria-hidden="true"></i>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import GraphCard from "@/components/graph/GraphCard.vue";
import { useGraphLabels } from "@/composables/useGraphLabels";
import { useLang } from "@/composables/useLang";
import {
  MAX_SCALE,
  MIN_SCALE,
  useZoomCanvas,
} from "@/composables/useZoomCanvas";
import { buildGroups, layoutGraph, PANEL, type Box } from "@/lib/graphLayout";
import { labelled } from "@/lib/labelled";
import { compareRank, isCompleteness } from "@/lib/schema";
import type { GraphMarks } from "@/lib/externalIssues";
import type { GraphEdge, GraphNode, GraphResponse } from "@/api/types";

const props = defineProps<{
  graph: GraphResponse;
  summary: string;
  /** Items et relations refusés d'un import simulé : signalés, et en tête de leur panneau. */
  marks?: GraphMarks;
  /** Ce qu'il faut dire d'un item, par son id, avant les attributs de sa relation. */
  notes?: ReadonlyMap<string, string>;
}>();
const emit = defineEmits<{ open: [node: GraphNode] }>();
const { t } = useI18n();
const { lang } = useLang();
const uid = useId();
const {
  itemSchema,
  relationSchema,
  typeName,
  relationName,
  nodeTitle,
  edgeRank,
  edgeDetails,
} = useGraphLabels();

const TONES = {
  quiet: "fill-(--el-border-color)",
  active: "fill-primary",
  danger: "fill-danger",
};
const STROKES = {
  quiet: "stroke-(--el-border-color)",
  active: "stroke-primary",
  danger: "stroke-danger",
};

const refusedEdge = (e?: GraphEdge) => !!e && !!props.marks?.edges.has(e);
const marked = (m: { node: GraphNode; edge?: GraphEdge }) =>
  !!props.marks?.nodes.has(m.node.id) || refusedEdge(m.edge);
function problem(m: { node: GraphNode; edge?: GraphEdge }): string {
  if (props.marks?.nodes.has(m.node.id)) return t("graph.view.refusedItem");
  return refusedEdge(m.edge) ? t("graph.view.refusedRelation") : "";
}

const detailsOf = (c: { node: GraphNode; edge?: GraphEdge }) =>
  [props.notes?.get(c.node.id), c.edge && edgeDetails(c.edge)]
    .filter(Boolean)
    .join(" · ");

const groups = computed(() =>
  buildGroups(props.graph, {
    preferred: (e) => isCompleteness(relationSchema(e.relation_type)),
    // Même relation dans un panneau : son rang, puis le titre (« Tome 2 » avant « Tome 10 »).
    compare: (a, b) =>
      Number(marked(b)) - Number(marked(a)) ||
      compareRank(
        relationSchema(a.edge.relation_type),
        a.edge.attributes,
        b.edge.attributes,
      ) ||
      nodeTitle(a.node).localeCompare(nodeTitle(b.node), lang.value, {
        numeric: true,
      }),
    compareGroups: (a, b) =>
      relationName(a.relationType).localeCompare(
        relationName(b.relationType),
        lang.value,
      ),
  }),
);
const expanded = ref<ReadonlySet<string>>(new Set());
const layout = computed(() =>
  layoutGraph(props.graph, groups.value, expanded.value),
);

const boxStyle = (b: Box) => ({
  left: `${b.x}px`,
  top: `${b.y}px`,
  width: `${b.width}px`,
  height: `${b.height}px`,
});

// ── Item survolé ou au focus : ses relations ressortent, le reste s'efface ──
const active = ref("");
function onEnter(e: PointerEvent, id: string) {
  // Au doigt, un appui ouvre le détail, qui dit les relations en toutes lettres.
  if (e.pointerType === "mouse" && !dragging.value) active.value = id;
}
function onFocus(e: FocusEvent, id: string) {
  if ((e.target as Element).matches(":focus-visible")) active.value = id;
}
const related = computed(() => {
  if (!active.value) return null;
  const ids = new Set([active.value]);
  for (const e of props.graph.edges) {
    if (e.source_id === active.value) ids.add(e.target_id);
    if (e.target_id === active.value) ids.add(e.source_id);
  }
  return ids;
});
const links = computed(() =>
  layout.value.links.map((l) => {
    const on = !!active.value && l.ids.includes(active.value);
    const tone: keyof typeof TONES = l.edges.some(refusedEdge)
      ? "danger"
      : on
        ? "active"
        : "quiet";
    return { ...l, active: on, tone };
  }),
);

// ── Vue ──
const viewport = ref<HTMLElement | null>(null);
const content = ref<HTMLElement | null>(null);
const { scale, dragging, zoomBy, fit, recenter } = useZoomCanvas(
  viewport,
  content,
  () => layout.value,
  () => {
    const { x, y, width, height } = layout.value.root;
    return { x: x + width / 2, y: y + height / 2 };
  },
);
const tools = computed(() => [
  {
    icon: "pi-minus",
    label: t("graph.view.zoomOut"),
    disabled: scale.value <= MIN_SCALE,
    run: () => zoomBy(1 / 1.25),
  },
  {
    icon: "pi-plus",
    label: t("graph.view.zoomIn"),
    disabled: scale.value >= MAX_SCALE,
    run: () => zoomBy(1.25),
  },
  { icon: "pi-expand", label: t("graph.view.fit"), disabled: false, run: fit },
  {
    icon: "pi-bullseye",
    label: t("graph.view.recenter"),
    disabled: false,
    run: recenter,
  },
]);

const foldLabel = (hidden: number) =>
  hidden ? t("graph.view.showMore", hidden) : t("graph.view.showLess");

/** Déplie ou replie un panneau ; son titre reste où il était à l'écran. */
async function toggle(key: string) {
  const top = () =>
    [...viewport.value!.querySelectorAll<HTMLElement>("[data-panel]")]
      .find((el) => el.dataset.panel === key)!
      .getBoundingClientRect();
  const before = top();
  const next = new Set(expanded.value);
  if (!next.delete(key)) next.add(key);
  expanded.value = next;
  await nextTick();
  const after = top();
  viewport.value!.scrollLeft += after.left - before.left;
  viewport.value!.scrollTop += after.top - before.top;
}
</script>
