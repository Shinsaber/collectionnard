<template>
  <section class="p-4 rounded-lg border border-line bg-surface">
    <h3 class="text-lg font-semibold text-ink mb-3">
      {{ t(`admin.external.connectors.${connector}.workTitle`) }}
    </h3>
    <form class="flex gap-2 mb-3" @submit.prevent="search">
      <label :for="inputId" class="sr-only">{{
        t(`admin.external.connectors.${connector}.workTitle`)
      }}</label>
      <ElInput
        :id="inputId"
        v-model="query"
        :placeholder="
          t(`admin.external.connectors.${connector}.workPlaceholder`)
        "
        clearable
      />
      <ElButton
        class="shrink-0"
        native-type="submit"
        type="primary"
        :loading="loading"
        :disabled="query.trim().length < 2"
      >
        <i v-if="!loading" class="pi pi-search mr-2" aria-hidden="true"></i>
        {{ t("admin.external.search") }}
      </ElButton>
    </form>

    <div
      v-if="modelValue"
      class="flex items-center gap-2 mb-3 text-sm"
      data-test="chosen-work"
    >
      <span class="font-medium text-ink">{{
        t("admin.external.work.chosen", { name: modelValue.label })
      }}</span>
      <ElButton
        size="small"
        text
        :aria-label="t('admin.external.work.clear')"
        @click="emit('update:modelValue', null)"
      >
        <i class="pi pi-times" aria-hidden="true"></i>
      </ElButton>
    </div>

    <ElTable
      v-if="hits"
      :data="hits"
      size="small"
      row-key="id"
      :empty-text="t('admin.external.work.none')"
      data-test="work-hits"
    >
      <ElTableColumn :label="t('admin.external.work.label')" min-width="180">
        <template #default="{ row }">
          <!-- Audit U-007 : radio native, au clavier comme au toucher ; une ligne d'ElTable ne prend pas le focus. -->
          <label
            class="flex cursor-pointer items-center gap-3 py-1 pointer-coarse:min-h-11"
          >
            <input
              type="radio"
              class="size-5 shrink-0 accent-primary"
              :name="inputId"
              :value="(row as ExternalWorkHit).id"
              :checked="modelValue?.id === (row as ExternalWorkHit).id"
              @change="emit('update:modelValue', row as ExternalWorkHit)"
            />
            <span
              ><span class="font-medium">{{
                (row as ExternalWorkHit).label
              }}</span
              ><ElTag
                v-if="(row as ExternalWorkHit).existing_item_id"
                size="small"
                type="info"
                class="ml-2"
                >{{ t("admin.external.inCatalog") }}</ElTag
              ><span
                v-if="isMobile && details(row as ExternalWorkHit)"
                class="block text-xs text-muted"
                >{{ details(row as ExternalWorkHit) }}</span
              ></span
            >
          </label>
        </template>
      </ElTableColumn>
      <ElTableColumn
        v-if="!isMobile"
        prop="description"
        :label="t('admin.external.work.description')"
        min-width="200"
      />
      <ElTableColumn
        v-if="!isMobile"
        prop="start_year"
        :label="t('admin.external.work.year')"
        width="80"
      />
      <ElTableColumn
        v-if="!isMobile"
        :label="t('admin.external.work.type')"
        width="100"
      >
        <template #default="{ row }">
          {{ typeName((row as ExternalWorkHit).item_type_id) }}
        </template>
      </ElTableColumn>
      <ElTableColumn width="50" align="center" class-name="touch-cell">
        <template #header>
          <span class="sr-only">{{ t("admin.external.openSource") }}</span>
        </template>
        <template #default="{ row }">
          <a
            :href="(row as ExternalWorkHit).source_url"
            class="inline-flex size-6 items-center justify-center pointer-coarse:size-11"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="t('admin.external.openSource')"
            @click.stop
            ><i class="pi pi-external-link" aria-hidden="true"></i
          ></a>
        </template>
      </ElTableColumn>
    </ElTable>
  </section>
</template>

<script setup lang="ts">
// Recherche d'une œuvre (Wikidata, album MusicBrainz…) ; la radio cochée désigne l'œuvre choisie.
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { externalApi } from "@/api/client";
import { useLang } from "@/composables/useLang";
import { useAnnounce } from "@/composables/useAnnounce";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import { useNotify } from "@/composables/useNotify";
import { useMetaTypes } from "@/stores/metaTypes";
import { typeTitle } from "@/lib/schema";
import type { ExternalWorkHit } from "@/api/types";

const props = defineProps<{
  modelValue: ExternalWorkHit | null;
  /** Connecteur (`bd-manga`, `novels`, `music`…). */
  connector: string;
}>();
const emit = defineEmits<{
  "update:modelValue": [hit: ExternalWorkHit | null];
}>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
const { announce } = useAnnounce();
const metaTypes = useMetaTypes();
const inputId = useId();
const isMobile = useMediaQuery(MOBILE_QUERY);

const query = ref("");
const hits = ref<ExternalWorkHit[] | null>(null);
const loading = ref(false);

function typeName(id: string): string {
  return typeTitle(
    metaTypes.itemTypes.find((it) => it.id === id),
    lang.value,
  );
}

/** Sur téléphone, ce que disent les colonnes retirées. */
function details(hit: ExternalWorkHit): string {
  return [hit.start_year, typeName(hit.item_type_id), hit.description]
    .filter(Boolean)
    .join(" · ");
}

async function search() {
  const q = query.value.trim();
  if (q.length < 2) return;
  loading.value = true;
  try {
    hits.value = await externalApi.searchWorks(props.connector, q);
    // Audit U-061 : le nombre de résultats se voit dans le tableau, il se dit aussi.
    const n = hits.value.length;
    announce(
      n
        ? t("admin.external.work.found", { n }, n)
        : t("admin.external.work.none"),
    );
  } catch (e) {
    notifyError(e, t("admin.external.searchFailed"));
  } finally {
    loading.value = false;
  }
}
</script>
