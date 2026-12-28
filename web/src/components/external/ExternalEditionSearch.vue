<template>
  <section class="p-4 rounded-lg border border-line bg-surface">
    <h3 class="text-lg font-semibold text-ink mb-3">
      {{ t(`admin.external.connectors.${connector}.editionTitle`) }}
    </h3>
    <form class="btn-row flex flex-wrap gap-2 mb-3" @submit.prevent="search">
      <ElRadioGroup v-model="mode" size="small" @change="clear">
        <ElRadioButton value="title">{{
          t("admin.external.edition.byTitle")
        }}</ElRadioButton>
        <ElRadioButton value="code">{{
          t(`admin.external.connectors.${connector}.byCode`)
        }}</ElRadioButton>
      </ElRadioGroup>
      <label :for="inputId" class="sr-only">{{
        t(`admin.external.connectors.${connector}.editionTitle`)
      }}</label>
      <ElInput
        :id="inputId"
        v-model="query"
        class="flex-1 min-w-48"
        :placeholder="
          mode === 'title'
            ? t(`admin.external.connectors.${connector}.editionPlaceholder`)
            : t(`admin.external.connectors.${connector}.codePlaceholder`)
        "
        clearable
      />
      <!-- Code-barres (lot M2) : passe en mode code et lance la recherche. -->
      <ScanButton @detected="onScanned" />
      <ElButton
        native-type="submit"
        type="primary"
        :loading="loading"
        :disabled="query.trim().length < 2"
      >
        <i v-if="!loading" class="pi pi-search mr-2" aria-hidden="true"></i>
        {{ t("admin.external.search") }}
      </ElButton>
    </form>

    <div v-if="modelValue.length > 0" class="mb-3" data-test="chosen-editions">
      <p class="text-sm font-medium text-ink mb-1">
        {{ t("admin.external.edition.chosen") }}
      </p>
      <div class="flex flex-wrap gap-2">
        <RemovableTag
          v-for="e in modelValue"
          :key="e.id"
          :remove-label="t('admin.external.edition.remove', { name: e.title })"
          @remove="toggle(e, false)"
          >{{ editionLabel(e) }}</RemovableTag
        >
      </div>
    </div>

    <!-- Romans : les traductions sont nombreuses (L'Étranger : 55 éditions) ; masquées par défaut. -->
    <div v-if="hasTranslations" class="mb-2 flex items-center gap-2 text-sm">
      <ElSwitch
        v-model="showTranslations"
        :aria-label="
          t('admin.external.edition.translations', { n: translationCount })
        "
      />
      {{ t("admin.external.edition.translations", { n: translationCount }) }}
    </div>
    <!-- Limite du serveur, dite avant d'être atteinte ; collée en haut de l'écran : la liste peut être longue. -->
    <p
      v-if="hits?.length || modelValue.length > 0"
      class="sticky top-(--sticky-top) z-10 mb-2 flex items-baseline gap-3 rounded-lg px-3 py-2 text-sm"
      :class="full ? 'bg-tint text-tint-ink' : 'bg-bar text-ink'"
      role="status"
      data-sticky-count
      data-test="edition-count"
    >
      <strong class="shrink-0 font-mono"
        >{{ modelValue.length }} / {{ MAX }}</strong
      >
      <span>
        <i v-if="full" class="pi pi-info-circle mr-1" aria-hidden="true"></i>
        {{
          t(
            full ? "admin.external.edition.full" : "admin.external.edition.max",
            {
              max: MAX,
            },
          )
        }}
      </span>
    </p>
    <LoadError v-if="error" inset :error="error" @retry="find()" />
    <ElTable
      v-else-if="hits"
      :data="shownHits"
      size="small"
      row-key="id"
      :empty-text="t('admin.external.edition.none')"
      data-test="edition-hits"
    >
      <ElTableColumn width="50" align="center" class-name="touch-cell">
        <template #header>
          <span class="sr-only">{{ t("admin.external.choose") }}</span>
        </template>
        <template #default="{ row }">
          <ElCheckbox
            class="mr-0! justify-center pointer-coarse:min-w-11"
            :model-value="isChosen(row as ExternalEditionHit)"
            :disabled="!isChosen(row as ExternalEditionHit) && full"
            :aria-label="
              t('admin.external.edition.choose', {
                name: (row as ExternalEditionHit).title,
              })
            "
            @change="(v) => toggle(row as ExternalEditionHit, !!v)"
          />
        </template>
      </ElTableColumn>
      <ElTableColumn :label="t('admin.external.edition.label')" min-width="200">
        <template #default="{ row }">
          <span class="font-medium">{{
            (row as ExternalEditionHit).title
          }}</span>
          <ElTag
            v-if="(row as ExternalEditionHit).existing_item_id"
            size="small"
            type="info"
            class="ml-2"
            >{{ t("admin.external.inCatalog") }}</ElTag
          >
          <div
            v-if="(row as ExternalEditionHit).matched_volume"
            class="text-xs text-muted"
          >
            {{ matchedLabel(row as ExternalEditionHit) }}
          </div>
          <div
            v-if="details(row as ExternalEditionHit)"
            class="text-xs text-muted"
          >
            {{ details(row as ExternalEditionHit) }}
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn
        v-if="!isMobile"
        :label="t(`admin.external.connectors.${connector}.publishers`)"
        min-width="140"
      >
        <template #default="{ row }">
          {{ (row as ExternalEditionHit).publishers.join(", ") }}
        </template>
      </ElTableColumn>
      <ElTableColumn
        v-if="!isMobile"
        prop="start_year"
        :label="t('admin.external.edition.year')"
        width="80"
      />
      <ElTableColumn width="50" align="center" class-name="touch-cell">
        <template #header>
          <span class="sr-only">{{ t("admin.external.openSource") }}</span>
        </template>
        <template #default="{ row }">
          <a
            :href="(row as ExternalEditionHit).source_url"
            class="inline-flex size-6 items-center justify-center pointer-coarse:size-11"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="t('admin.external.openSource')"
            ><i class="pi pi-external-link" aria-hidden="true"></i
          ></a>
        </template>
      </ElTableColumn>
    </ElTable>
  </section>
</template>

<script setup lang="ts">
// Recherche d'éditions (BnF : titre ou ISBN d'un tome ; MusicBrainz : titre ou code-barres) ; plusieurs
// éditions peuvent être cochées (10 au plus, limite du serveur). `suggestion` (titre de
// l'œuvre choisie) préremplit la recherche par titre et la lance.
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { languageName } from "@/lib/schema";
import { externalApi } from "@/api/client";
import { useAnnounce } from "@/composables/useAnnounce";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import { useLoad } from "@/composables/useLoad";
import type { ExternalEditionHit } from "@/api/types";
import LoadError from "@/components/common/LoadError.vue";
import RemovableTag from "@/components/common/RemovableTag.vue";
import ScanButton from "@/components/common/ScanButton.vue";

const MAX = 10;

const props = defineProps<{
  modelValue: ExternalEditionHit[];
  suggestion?: string;
  /** Œuvre choisie (QID, MBID) : ses éditions sont listées si le connecteur le permet (`byWork`). */
  work?: string;
  byWork?: boolean;
  /** Connecteur (`bd-manga`, `novels`, `music`…). */
  /** Code de recherche d'une édition : ISBN (livres) ou code-barres (musique). */
  code?: "isbn" | "barcode";
  connector: string;
  /** Code-barres venu de la page « Scanner » (`?code=`, M3) : cherché dès qu'il est fourni. */
  initialCode?: string;
}>();
const emit = defineEmits<{
  "update:modelValue": [editions: ExternalEditionHit[]];
}>();

const { t } = useI18n();
const { lang } = useLang();
const { announce } = useAnnounce();
const inputId = useId();
const isMobile = useMediaQuery(MOBILE_QUERY);

const full = computed(() => props.modelValue.length >= MAX);
const mode = ref<"title" | "code">("title");
const query = ref("");
const hits = ref<ExternalEditionHit[] | null>(null);

type Search = Parameters<typeof externalApi.searchEditions>[1];
let asked: Search | null = null;
// Une seule recherche à la fois, par œuvre, par titre ou par code : la dernière demandée l'emporte (audit Q-040).
const { loading, error, load, cancel } = useLoad(
  async (search: Search) => {
    const found = await externalApi.searchEditions(props.connector, search);
    return () => (hits.value = found);
  },
  { idle: true, onFail: () => (hits.value = null) },
);
/** Sans argument, refait la dernière recherche (« Réessayer »). */
async function find(search = asked) {
  if (!search) return;
  asked = search;
  await load(search);
}
/** Autre façon de chercher : ni les résultats d'avant, ni ceux qui arriveraient encore. */
function clear() {
  cancel();
  hits.value = null;
}

watch(
  () => props.suggestion,
  (s) => {
    if (props.byWork && props.work) return; // éditions de l'œuvre (ci-dessous)
    if (s && mode.value === "title") {
      query.value = s;
      void search();
    }
  },
);

// Œuvre choisie : toutes ses éditions (roman : notice d'œuvre BnF ; album : parutions MusicBrainz), sans saisie.
watch(
  [() => props.work, () => props.byWork] as const,
  ([work, byWork]) => {
    if (!work || !byWork) return;
    if (props.suggestion) query.value = props.suggestion;
    void find({ work });
  },
  { immediate: true },
);

// Éditions dans une autre langue que le français (langue inconnue : gardée).
const showTranslations = ref(false);
const isTranslation = (e: ExternalEditionHit) =>
  !!e.languages?.length && !e.languages.includes("fr");
const translationCount = computed(
  () => (hits.value ?? []).filter(isTranslation).length,
);
const hasTranslations = computed(() => translationCount.value > 0);
const shownHits = computed(() =>
  showTranslations.value
    ? (hits.value ?? [])
    : (hits.value ?? []).filter((e) => !isTranslation(e)),
);

/** Détails d'une édition : sur téléphone éditeurs et année, qui n'ont plus leur colonne ; langue, collection et ISBN (romans) ; artiste, supports, pays, référence et code-barres (musique). */
function details(e: ExternalEditionHit): string {
  return [
    ...(isMobile.value ? [e.publishers.join(", "), e.start_year] : []),
    e.artist,
    e.format,
    e.country,
    e.languages?.map((l) => languageName(l, lang.value)).join(", "),
    e.collection,
    e.catalog_number,
    e.isbn ?? e.barcode,
  ]
    .filter(Boolean)
    .join(" · ");
}

// Audit U-061 : le nombre de résultats se voit dans le tableau, il se dit aussi.
watch(hits, (list) => {
  if (!list) return;
  const n = shownHits.value.length;
  announce(
    n
      ? t("admin.external.edition.found", { n }, n)
      : t("admin.external.edition.none"),
  );
});

async function search() {
  const q = query.value.trim();
  if (q.length < 2) return;
  if (mode.value === "title") await find({ q });
  else await find(props.code === "barcode" ? { barcode: q } : { isbn: q });
}

function onScanned(code: string) {
  mode.value = "code";
  clear();
  query.value = code;
  void search();
}

watch(
  () => props.initialCode,
  (code) => {
    if (code) onScanned(code);
  },
  { immediate: true },
);

function isChosen(e: ExternalEditionHit): boolean {
  return props.modelValue.some((c) => c.id === e.id);
}

function toggle(e: ExternalEditionHit, on: boolean) {
  const rest = props.modelValue.filter((c) => c.id !== e.id);
  emit("update:modelValue", on ? [...rest, e] : rest);
}

function editionLabel(e: ExternalEditionHit): string {
  const parts = [e.title, e.publishers.join(", "), e.start_year];
  return parts.filter((p) => p !== undefined && p !== "").join(" · ");
}

function matchedLabel(e: ExternalEditionHit): string {
  const v = e.matched_volume!;
  return v.number !== undefined
    ? t("admin.external.edition.matched", { number: v.number, title: v.title })
    : t("admin.external.edition.matchedNoNumber", { title: v.title });
}
</script>
