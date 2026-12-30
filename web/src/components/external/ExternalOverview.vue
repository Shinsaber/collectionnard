<template>
  <section
    v-if="root"
    class="mt-6"
    :aria-labelledby="titleId"
    data-test="external-overview"
  >
    <h3 :id="titleId" class="mb-1 font-semibold text-ink">
      {{ t("admin.external.graph.title") }}
    </h3>
    <p class="mb-3 text-sm text-muted">
      {{ t("admin.external.graph.intro") }}
    </p>
    <ExternalPlanGraph
      :plan="plan"
      :selected="selected"
      :overrides="overrides"
      :root="root"
      :summary="t('admin.external.graph.title')"
      @save="(key, attributes) => emit('save', key, attributes)"
      @restore="(key) => emit('restore', key)"
    />
  </section>
</template>

<script setup lang="ts">
// Simulation réussie : ce que l'import va écrire, dans le graphe des relations. Rien sans relation à montrer.
import { computed, useId } from "vue";
import { useI18n } from "vue-i18n";
import { overviewRoot } from "@/lib/externalIssues";
import type { Overrides } from "@/lib/externalPlan";
import type { ExternalPlan } from "@/api/types";
import ExternalPlanGraph from "./ExternalPlanGraph.vue";

const props = defineProps<{
  plan: ExternalPlan;
  selected: string[];
  overrides: Overrides;
}>();
const emit = defineEmits<{
  save: [key: string, attributes: Record<string, unknown>];
  restore: [key: string];
}>();
const { t } = useI18n();
const titleId = useId();
const root = computed(() => overviewRoot(props.plan, props.selected));
</script>
