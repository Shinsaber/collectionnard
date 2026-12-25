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
    />
    <!-- Import appliqué : active = 4 pour que la dernière étape passe elle aussi au vert. -->
    <!-- Titre de l'étape (audits U-061 et U-063) : il reçoit le focus à chaque changement d'étape. Seul sur mobile, où
         les étapes horizontales ne tiennent pas ; ailleurs, elles le montrent déjà. -->
    <h2
      ref="stepTitle"
      tabindex="-1"
      class="mb-5 font-mono text-xs uppercase tracking-wider text-muted md:sr-only"
      data-test="step-title"
    >
      {{
        t("admin.external.stepOf", {
          n: step + 1,
          total: 4,
          title: t(`admin.external.steps.${STEP_KEYS[step]}`),
        })
      }}
    </h2>
    <ElSteps
      v-if="!isMobile"
      :active="step === 3 ? 4 : step"
      finish-status="success"
      class="mb-6"
      data-test="steps"
    >
      <ElStep :title="t('admin.external.steps.search')" />
      <ElStep :title="t('admin.external.steps.selection')" />
      <ElStep :title="t('admin.external.steps.simulation')" />
      <ElStep :title="t('admin.external.steps.done')" />
    </ElSteps>

    <!--
      1. Recherche : masquée (v-show) et non détruite aux étapes suivantes, pour que « Retour »
      retrouve les résultats et la saisie sans relancer Wikidata / la BnF. « Nouvel import »
      la remonte à neuf (clé).
    -->
    <div v-show="step === 0" :key="searchKey" class="space-y-4">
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
        <ElButton @click="step = 0">{{ t("admin.external.back") }}</ElButton>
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
      <ImportReportView :report="report" :entities="ENTITIES" />
      <div class="mt-4 flex flex-wrap gap-2">
        <template v-if="step === 2">
          <ElButton @click="step = 1">{{ t("admin.external.back") }}</ElButton>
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
        <template v-else>
          <!-- Un lien à l'allure d'un bouton, pas un bouton dans un lien (audit U-063). -->
          <RouterLink
            v-if="workItemId"
            :to="`/items/${workItemId}`"
            class="el-button el-button--primary"
            >{{ t("admin.external.openWork") }}</RouterLink
          >
          <ElButton
            v-if="imported.length"
            data-test="external-collect"
            @click="batchVisible = true"
            >{{ t("batch.addParts") }}…</ElButton
          >
          <ElButton @click="restart">{{
            t("admin.external.restart")
          }}</ElButton>
          <BatchAddDialog
            v-model:visible="batchVisible"
            :candidates="imported"
            :preselect="false"
          />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
// Import depuis les sources externes (admin, un connecteur par sorte de collection) : recherche d'une œuvre
// (Wikidata, MusicBrainz…) et d'éditions (BnF, MusicBrainz…), aperçu à cocher, simulation, import (tout ou rien).
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { externalApi } from "@/api/client";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { importedCandidates } from "@/lib/batch";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useMetaTypes } from "@/stores/metaTypes";
import { usePlacements } from "@/composables/usePlacements";
import {
  defaultSelection,
  keepSelection,
  selectedOverrides,
  writtenCount,
  type Overrides,
} from "@/lib/externalPlan";
import ExternalConnectorPicker from "@/components/external/ExternalConnectorPicker.vue";
import ExternalWorkSearch from "@/components/external/ExternalWorkSearch.vue";
import ExternalEditionSearch from "@/components/external/ExternalEditionSearch.vue";
import ExternalPlanView from "@/components/external/ExternalPlanView.vue";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import ImportReportView from "@/components/common/ImportReportView.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import type {
  ConnectorInfo,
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
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const metaTypes = useMetaTypes();
const isMobile = useMediaQuery(MOBILE_QUERY);
const STEP_KEYS = ["search", "selection", "simulation", "done"] as const;

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
/** Code-barres venu de la page « Scanner » (`?code=…`, M3) : recherche d'édition lancée d'office. */
const initialCode = ref<string | undefined>(
  typeof route.query.code === "string" ? route.query.code : undefined,
);
const step = ref(0);
const stepTitle = ref<HTMLElement | null>(null);
watch(step, () => void nextTick(() => stepTitle.value?.focus()));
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
// Connecteur courant ; la liste vient du serveur (seuls les connecteurs embarqués).
const connectors = ref<ConnectorInfo[]>([]);
const connector = ref("bd-manga");
const info = computed(() =>
  connectors.value.find((c) => c.id === connector.value),
);
watch(connector, () => restart());

onMounted(() => {
  externalApi
    .connectors()
    .then((list) => {
      connectors.value = list;
      const wanted = route.query.connector;
      if (typeof wanted === "string" && list.some((c) => c.id === wanted))
        connector.value = wanted;
      else if (list.length && !list.some((c) => c.id === connector.value))
        connector.value = list[0]!.id;
    })
    .catch((e: unknown) => notifyError(e));
  // Types et relations : libellés des nœuds et des rôles.
  Promise.all([metaTypes.loadItemTypes(), metaTypes.loadRelationTypes()]).catch(
    (e: unknown) => notifyError(e),
  );
});

const hasSelection = computed(() => !!work.value || editions.value.length > 0);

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
    step.value = 1;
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
  if (await run(true)) step.value = 2;
}

async function apply() {
  const ok = await confirm({
    title: t("admin.external.confirmTitle"),
    message: t("admin.external.confirmApply", {
      written: plan.value
        ? writtenCount(plan.value, selected.value, overrides.value)
        : 0,
    }),
    confirmText: t("admin.external.apply"),
    danger: true,
  });
  if (!ok) return;
  const r = await run(false);
  if (r?.applied) {
    notifySuccess(t("admin.external.imported"));
    step.value = 3;
  }
}

/** Œuvre importée (ou complétée) : lien vers sa fiche une fois l'import appliqué. */
const workItemId = computed(() => {
  const key = plan.value?.nodes.find((n) => n.role === "work")?.key;
  return key && report.value?.applied ? report.value.item_ids[key] : undefined;
});

/** Items écrits ou retrouvés par l'import, à ajouter d'un coup à une collection (version 1.0, lot 5). */
const batchVisible = ref(false);
const imported = computed(() =>
  plan.value && report.value?.applied
    ? importedCandidates(
        plan.value,
        selected.value,
        overrides.value,
        report.value.item_ids,
        { items: metaTypes.itemTypes, relations: metaTypes.relationTypes },
        lang.value,
      )
    : [],
);

function restart() {
  // « Nouvel import » après un import : le code scanné ne se relance pas (un changement de connecteur
  // à la première étape le garde et le cherche dans la nouvelle source).
  if (step.value !== 0) initialCode.value = undefined;
  searchKey.value++;
  step.value = 0;
  work.value = null;
  editions.value = [];
  plan.value = null;
  selected.value = [];
  overrides.value = {};
  placements.reset();
  report.value = null;
}
</script>
