<template>
  <div class="max-w-5xl">
    <PageHeader :title="t('admin.external.title')">
      <template #subtitle>
        <p class="max-w-3xl text-[15px] text-muted">
          {{ t(`admin.external.connectors.${connector}.intro`) }}
        </p>
      </template>
    </PageHeader>
    <ExternalConnectorPicker
      v-if="connectors.length > 1"
      v-model="connector"
      :connectors="connectors"
      :dirty="step < 3 && hasSelection"
      :busy="busy"
    />
    <ExternalSteps ref="steps" :step="step" />

    <!-- 1. Recherche : masquée (v-show) et non détruite aux étapes suivantes, pour que « Retour » retrouve les
         résultats et la saisie sans relancer Wikidata / la BnF. « Nouvel import » la remonte à neuf (clé). -->
    <LoadError
      v-if="sourcesError"
      :error="sourcesError"
      @retry="loadConnectors"
    />
    <div
      v-show="step === 0 && !sourcesError"
      :key="searchKey"
      class="space-y-4"
    >
      <ExternalWorkSearch v-model="work" :connector="connector" />
      <ExternalEditionSearch
        v-model="editions"
        :connector="connector"
        :suggestion="work?.label"
        :work="work?.id"
        :by-work="info?.editions_by_work"
        :code="info?.edition_code"
        :initial-code="info ? initialCode : undefined"
      />
      <div class="flex items-center gap-3">
        <ElButton
          type="primary"
          :disabled="!hasSelection"
          :loading="busy"
          @click="loadPreview"
        >
          <i v-if="!busy" class="pi pi-eye mr-2" aria-hidden="true"></i>
          {{ t("admin.external.preview") }}
        </ElButton>
        <span v-if="!hasSelection" class="text-sm text-muted">{{
          t("admin.external.needSelection")
        }}</span>
      </div>
    </div>

    <!-- 2. Sélection -->
    <div v-if="step === 1 && plan">
      <ExternalPlanView
        v-model="selected"
        v-model:overrides="overrides"
        :plan="plan"
        :connector="connector"
        :busy="busy"
        @place="changePlace"
      />
      <div class="mt-4 flex flex-wrap gap-2">
        <ElButton @click="back">{{ t("admin.external.back") }}</ElButton>
        <ElButton
          v-if="auth.canEditCatalog"
          type="primary"
          :disabled="selected.length === 0"
          :loading="busy"
          @click="simulate"
        >
          <i v-if="!busy" class="pi pi-search mr-2" aria-hidden="true"></i>
          {{ t("admin.external.simulate") }}
        </ElButton>
        <!-- Membre (P4-3b) : la sélection devient une proposition relue par un contributeur. -->
        <ElButton
          v-else
          type="primary"
          :disabled="selected.length === 0"
          :loading="busy"
          data-test="external-propose"
          @click="propose"
        >
          <i v-if="!busy" class="pi pi-send mr-2" aria-hidden="true"></i>
          {{ t("proposals.propose") }}
        </ElButton>
      </div>
    </div>

    <!-- 3. Simulation / 4. Terminé -->
    <div v-else-if="step >= 2 && report">
      <ImportReportView :report="report" :entities="ENTITIES">
        <template v-if="plan" #errors>
          <ExternalIssues
            :plan="plan"
            :selected="selected"
            :overrides="overrides"
            :report="report"
            :busy="busy"
            @save="correct"
            @restore="(key) => correct(key)"
            @exclude="exclude"
          />
        </template>
      </ImportReportView>
      <div class="mt-4 flex flex-wrap gap-2">
        <template v-if="step === 2">
          <ElButton @click="back">{{ t("admin.external.back") }}</ElButton>
          <ElButton
            v-if="report.errors.length === 0"
            type="danger"
            :loading="busy"
            @click="apply"
          >
            <i v-if="!busy" class="pi pi-upload mr-2" aria-hidden="true"></i>
            {{ t("admin.external.apply") }}
          </ElButton>
        </template>
        <ExternalDoneActions
          v-else-if="plan"
          :plan="plan"
          :selected="selected"
          :overrides="overrides"
          :item-ids="report.item_ids"
          @restart="restart"
        />
      </div>
      <!-- Sous les boutons : importer ne demande pas de passer le graphe. -->
      <ExternalOverview
        v-if="plan && step === 2 && report.errors.length === 0"
        :plan="plan"
        :selected="selected"
        :overrides="overrides"
        @save="correct"
        @restore="(key) => correct(key)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
// Import depuis les sources externes (admin, un connecteur par sorte de collection) : recherche d'une œuvre
// (Wikidata, MusicBrainz…) et d'éditions (BnF, MusicBrainz…), aperçu à cocher, simulation, import (tout ou rien).
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { externalApi } from "@/api/client";
import { useConnectors } from "@/composables/useConnectors";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useMetaTypes } from "@/stores/metaTypes";
import { usePlacements } from "@/composables/usePlacements";
import { useAnnounce } from "@/composables/useAnnounce";
import { useStepHistory } from "@/composables/useStepHistory";
import {
  defaultSelection,
  EXTERNAL_STEPS,
  keepSelection,
  selectedOverrides,
  writtenCount,
  type Overrides,
} from "@/lib/externalPlan";
import ExternalConnectorPicker from "@/components/external/ExternalConnectorPicker.vue";
import ExternalWorkSearch from "@/components/external/ExternalWorkSearch.vue";
import ExternalEditionSearch from "@/components/external/ExternalEditionSearch.vue";
import ExternalDoneActions from "@/components/external/ExternalDoneActions.vue";
import ExternalIssues from "@/components/external/ExternalIssues.vue";
import ExternalOverview from "@/components/external/ExternalOverview.vue";
import ExternalSteps from "@/components/external/ExternalSteps.vue";
import ExternalPlanView from "@/components/external/ExternalPlanView.vue";
import ImportReportView from "@/components/common/ImportReportView.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import type {
  ExternalEditionHit,
  ExternalImportReport,
  ExternalImportRequest,
  ExternalPlacement,
  ExternalPlan,
  ExternalWorkHit,
  ImportEntity,
} from "@/api/types";

/** L'import externe n'écrit que des items et des relations. */
const ENTITIES: ImportEntity[] = ["items", "relations"];

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const metaTypes = useMetaTypes();
const { announce } = useAnnounce();

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
/** Code-barres venu de la page « Scanner » (`?code=…`, M3) : recherche d'édition lancée d'office. */
const initialCode = ref<string | undefined>(
  typeof route.query.code === "string" ? route.query.code : undefined,
);
const steps = ref<InstanceType<typeof ExternalSteps> | null>(null);
/** Change à chaque « Nouvel import » : remonte la recherche (résultats et saisie vidés). */
const searchKey = ref(0);
const work = ref<ExternalWorkHit | null>(null);
const editions = ref<ExternalEditionHit[]>([]);
const plan = ref<ExternalPlan | null>(null);
const selected = ref<string[]>([]);
const overrides = ref<Overrides>({});
const placements = usePlacements();
const report = ref<ExternalImportReport | null>(null);
const busy = ref(false);

// Une étape par entrée de l'historique : « retour » ramène à la précédente, tant que ce qu'elle montre est à jour.
const { step, next, replace, back } = useStepHistory(EXTERNAL_STEPS, () =>
  !plan.value ? 0 : !report.value ? 1 : report.value.applied ? 3 : 2,
);
watch([work, editions], () => {
  if (step.value === 0) plan.value = null;
});
watch([plan, selected, overrides], () => {
  if (step.value === 1) report.value = null;
});
// Revenir sur un import appliqué : l'aperçu ne dit plus l'état du catalogue.
watch(step, (now) => {
  if (now < 3 && report.value?.applied) restart();
});
const {
  connectors,
  connector,
  info,
  error: sourcesError,
  load: loadConnectors,
} = useConnectors();
watch(connector, () => restart());

onMounted(() => {
  loadConnectors();
  // Types et relations : libellés des nœuds et des rôles.
  Promise.all([metaTypes.loadItemTypes(), metaTypes.loadRelationTypes()]).catch(
    (e: unknown) => notifyError(e),
  );
});

const hasSelection = computed(() => !!work.value || editions.value.length > 0);
useLeaveGuard(() => step.value < 3 && hasSelection.value && !busy.value);

function request(withSelection: boolean): ExternalImportRequest {
  return {
    work: work.value?.id,
    editions: editions.value.map((e) => e.id),
    ...placements.request(),
    ...(withSelection
      ? {
          selected: selected.value,
          overrides: selectedOverrides(overrides.value, selected.value),
        }
      : {}),
  };
}

async function loadPreview() {
  busy.value = true;
  placements.keepFor(editions.value.map((e) => e.id));
  try {
    plan.value = await externalApi.preview(connector.value, request(false));
    selected.value = defaultSelection(plan.value);
    overrides.value = {};
    report.value = null;
    await next(1);
  } catch (e) {
    notifyError(e, t("admin.external.previewFailed"));
  } finally {
    busy.value = false;
  }
}

/** Œuvre d'une édition ou univers changés (version 1.0, lot 8d) : aperçu refait, choix et corrections gardés. */
async function changePlace(edition: string | null, choice: ExternalPlacement) {
  const before = plan.value;
  if (!before) return;
  const undo = placements.place(edition, choice);
  busy.value = true;
  try {
    const after = await externalApi.preview(connector.value, request(false));
    selected.value = keepSelection(before, after, selected.value);
    plan.value = after;
  } catch (e) {
    undo();
    notifyError(e, t("admin.external.previewFailed"));
  } finally {
    busy.value = false;
  }
}

async function run(dryRun: boolean): Promise<ExternalImportReport | null> {
  busy.value = true;
  try {
    report.value = await externalApi.importSelection(
      connector.value,
      request(true),
      dryRun,
    );
    return report.value;
  } catch (e) {
    notifyError(e, t("admin.external.importFailed"));
    return null;
  } finally {
    busy.value = false;
  }
}

async function propose() {
  busy.value = true;
  try {
    const p = await externalApi.propose(connector.value, {
      ...request(true),
      title: work.value?.label ?? editions.value[0]?.title,
    });
    notifySuccess(t("proposals.sent"));
    await router.push(`/proposals/${p.id}`);
  } catch (e) {
    notifyError(e);
  } finally {
    busy.value = false;
  }
}

async function simulate() {
  if (await run(true)) await next(2);
}

/** Simulation refaite sur place après une correction : son résultat est dit, et le focus revient en haut. */
async function simulateAgain() {
  const r = await run(true);
  if (!r) return;
  announce(
    r.errors.length > 0
      ? t("admin.importExport.hasErrors", r.errors.length)
      : t("admin.importExport.simulationOk"),
  );
  steps.value?.focus();
}

/** Nœud corrigé depuis les erreurs, et coché ; sans attributs, la proposition des sources est rétablie. */
function correct(key: string, attributes?: Record<string, unknown>) {
  const rest = { ...overrides.value };
  delete rest[key];
  overrides.value = attributes ? { ...rest, [key]: attributes } : rest;
  if (!selected.value.includes(key)) selected.value = [...selected.value, key];
  return simulateAgain();
}

/** Nœud décoché depuis les erreurs ; le dernier ramène à la sélection. */
function exclude(key: string) {
  selected.value = selected.value.filter((k) => k !== key);
  return selected.value.length > 0 ? simulateAgain() : back();
}

async function apply() {
  const written = plan.value
    ? writtenCount(plan.value, selected.value, overrides.value)
    : 0;
  const ok = await confirm({
    title: t("admin.external.confirmTitle"),
    message: t("admin.external.confirmApply", { written }, written),
    confirmText: t("admin.external.apply"),
    danger: true,
  });
  if (!ok) return;
  const r = await run(false);
  if (r?.applied) {
    notifySuccess(t("admin.external.imported"));
    await replace(3);
  }
}

function restart() {
  // « Nouvel import » après un import : le code scanné ne se relance pas (un changement de connecteur
  // à la première étape le garde et le cherche dans la nouvelle source).
  if (step.value !== 0) initialCode.value = undefined;
  searchKey.value++;
  work.value = null;
  editions.value = [];
  plan.value = null;
  selected.value = [];
  overrides.value = {};
  placements.reset();
  report.value = null;
}
</script>
