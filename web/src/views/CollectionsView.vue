<template>
  <div>
    <PageHeader
      :title="t('collections.list.title')"
      :meta="
        pag.loading.value || loadError
          ? undefined
          : t('collections.list.count', pag.total.value)
      "
    >
      <template #actions>
        <ElButton @click="importVisible = true">
          <i class="pi pi-upload mr-2" aria-hidden="true"></i>
          {{ t("collections.import.button") }}
        </ElButton>
        <ElButton type="primary" @click="openCreate">
          <i class="pi pi-plus mr-2" aria-hidden="true"></i>
          {{ t("collections.list.new") }}
        </ElButton>
      </template>
    </PageHeader>

    <ElSelect
      v-model="filterTypeId"
      :placeholder="t('collections.list.allTypes')"
      clearable
      size="large"
      class="mb-5 w-full! sm:w-64!"
      :aria-label="t('collections.list.filterByType')"
    >
      <ElOption
        v-for="ct in collectionTypes"
        :key="ct.id"
        :label="typeTitle(ct, lang)"
        :value="ct.id"
      />
    </ElSelect>

    <AppSpinner v-if="pag.loading.value" />
    <LoadError v-else-if="loadError" :error="loadError" @retry="load" />

    <!-- Cartes : le titre est un lien étendu à toute la carte ; modifier et supprimer sont dans la page
         de la collection, la place libérée va au compteur d'items (retours v0.4.0). -->
    <ul
      v-else-if="pag.data.value.length"
      class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      <li
        v-for="col in pag.data.value"
        :key="col.id"
        class="relative flex flex-col gap-3 rounded-2xl bg-surface p-4.5 shadow-card transition-shadow hover:shadow-raised"
      >
        <div class="flex items-start gap-3.5">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-tint text-tint-ink"
          >
            <NavIcon name="collections" />
          </span>
          <div class="flex min-w-0 flex-1 flex-col">
            <RouterLink
              :to="`/collections/${col.id}`"
              class="truncate text-base font-bold text-ink after:absolute after:inset-0 after:rounded-2xl"
              >{{ col.name }}</RouterLink
            >
            <span class="text-[13px] text-muted">{{
              col.collection_type ? typeTitle(col.collection_type, lang) : "?"
            }}</span>
          </div>
          <!-- Compteur à droite du titre, en grand, avec son unité dessous. -->
          <div
            class="flex shrink-0 flex-col items-end"
            data-test="collection-count"
          >
            <span class="font-mono text-2xl font-bold leading-none text-ink">{{
              col.item_count
            }}</span>
            <span
              class="mt-1 font-mono text-[11px] uppercase tracking-wider text-muted"
              >{{ t("collections.list.unit", col.item_count) }}</span
            >
          </div>
        </div>
        <p v-if="col.description" class="line-clamp-2 text-sm text-muted">
          {{ col.description }}
        </p>
      </li>
    </ul>

    <div
      v-else
      class="flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-12 text-center text-muted shadow-card"
    >
      <NavIcon name="collections" :size="32" />
      <p>{{ t("collections.list.empty") }}</p>
      <ElButton type="primary" @click="openCreate">
        <i class="pi pi-plus mr-2" aria-hidden="true"></i>
        {{ t("collections.list.new") }}
      </ElButton>
    </div>

    <!-- Audit U-001 : au-delà d'une page, les collections suivantes restaient introuvables. -->
    <ElPagination
      v-if="!pag.loading.value"
      class="mt-4 justify-center md:justify-end"
      hide-on-single-page
      :layout="isMobile ? 'prev, pager, next' : 'total, prev, pager, next'"
      :pager-count="isMobile ? 5 : 7"
      :total="pag.total.value"
      :page-size="pag.perPage.value"
      :current-page="pag.page.value"
      @current-change="pag.goToPage"
    />

    <!-- Création (la modification et la suppression sont dans la page de la collection, retours v0.4.0) -->
    <ElDialog
      v-model="dialogVisible"
      :title="t('collections.list.new')"
      width="28rem"
      :before-close="guard.beforeClose"
    >
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1">
          <label for="col-type" class="text-sm font-medium">{{
            t("collections.list.collectionType")
          }}</label>
          <ElSelect
            id="col-type"
            v-model="form.collection_type_id"
            :placeholder="t('collections.list.choose')"
          >
            <ElOption
              v-for="ct in collectionTypes"
              :key="ct.id"
              :label="typeTitle(ct, lang)"
              :value="ct.id"
            />
          </ElSelect>
        </div>
        <div class="flex flex-col gap-1">
          <label for="col-name" class="text-sm font-medium">{{
            t("common.name")
          }}</label>
          <ElInput
            id="col-name"
            v-model="form.name"
            maxlength="255"
            :placeholder="t('collections.list.namePlaceholder')"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label for="col-desc" class="text-sm font-medium">{{
            t("common.description")
          }}</label>
          <ElInput
            id="col-desc"
            v-model="form.description"
            type="textarea"
            :rows="2"
          />
        </div>
        <CollectionSettingsFields
          v-if="selectedType"
          v-model:item-type-ids="form.item_type_ids"
          v-model:default-sort="form.default_sort"
          v-model:group-by="form.group_by"
          :collection-type="selectedType"
        />
      </div>
      <template #footer>
        <ElButton text @click="guard.close()">{{
          t("common.cancel")
        }}</ElButton>
        <ElButton type="primary" :loading="saving" @click="save">
          <i class="pi pi-check mr-2" aria-hidden="true"></i>
          {{ t("common.create") }}
        </ElButton>
      </template>
    </ElDialog>

    <CollectionImportDialog
      v-model:visible="importVisible"
      @imported="(id) => router.push(`/collections/${id}`)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { collectionApi } from "@/api/client";
import { usePagination } from "@/composables/usePagination";
import { useQueryState } from "@/composables/useQueryState";
import { useLang } from "@/composables/useLang";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useDirty } from "@/composables/useDirty";
import { useNotify } from "@/composables/useNotify";
import { useMetaTypes } from "@/stores/metaTypes";
import { typeTitle } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import NavIcon from "@/components/layout/NavIcon.vue";
import CollectionImportDialog from "@/components/collection/CollectionImportDialog.vue";
import CollectionSettingsFields from "@/components/collection/CollectionSettingsFields.vue";
import type { CollectionCreate } from "@/api/types";

const router = useRouter();
const importVisible = ref(false);
const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
// Page et filtre dans l'adresse : le retour d'une collection les retrouve (audit C-035).
const page = useQueryState("page", 1);
const typeQuery = useQueryState("type", "");
const pag = usePagination(collectionApi.list, { page });
const metaTypes = useMetaTypes();
const collectionTypes = computed(() => metaTypes.collectionTypes);
/** Type filtré ; `undefined` : tous (la croix du sélecteur). */
const filterTypeId = computed({
  get: () => typeQuery.value || undefined,
  set: (id) => {
    typeQuery.value = id ?? "";
    page.value = 1;
  },
});
/** Échec du chargement, montré à la place de la liste (audit U-027). */
const loadError = ref<unknown>(null);
const isMobile = useMediaQuery(MOBILE_QUERY);

const dialogVisible = ref(false);
const saving = ref(false);
const form = ref<Required<CollectionCreate>>(emptyForm());

// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const { dirty, markClean } = useDirty(() => form.value);
const guard = useCloseGuard(
  () => dirty.value,
  () => (dialogVisible.value = false),
);
const selectedType = computed(() =>
  collectionTypes.value.find((ct) => ct.id === form.value.collection_type_id),
);

function emptyForm(): Required<CollectionCreate> {
  return {
    collection_type_id: "",
    name: "",
    description: "",
    item_type_ids: [],
    default_sort: "",
    group_by: null,
  };
}

onMounted(async () => {
  await metaTypes
    .loadCollectionTypes()
    .catch((e) => notifyError(e, t("collections.typesUnavailable")));
  load();
});
watch([page, typeQuery], load);

function load() {
  loadError.value = null;
  pag
    .load(filterTypeId.value ? { collection_type_id: filterTypeId.value } : {})
    .catch((e) => (loadError.value = e));
}

function openCreate() {
  form.value = emptyForm();
  markClean();
  dialogVisible.value = true;
}

async function save() {
  saving.value = true;
  try {
    await collectionApi.create(form.value);
    notifySuccess(t("collections.list.created"));
    dialogVisible.value = false;
    if (page.value === 1) load();
    else page.value = 1;
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
