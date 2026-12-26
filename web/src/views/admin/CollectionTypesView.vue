<template>
  <div>
    <PageHeader
      :title="t('admin.collectionTypes.title')"
      :meta="
        pag.loading.value || loadError
          ? undefined
          : t('admin.shared.typeCount', pag.total.value)
      "
    >
      <template #actions>
        <ElButton type="primary" @click="router.push(`${BASE}/new`)">
          <i class="pi pi-plus mr-2" aria-hidden="true"></i>
          {{ t("admin.shared.newType") }}
        </ElButton>
      </template>
    </PageHeader>

    <LoadError v-if="loadError" :error="loadError" @retry="load" />
    <AdminTypeList
      v-else
      :rows="rows"
      :loading="pag.loading.value"
      :base-path="BASE"
      :summary-label="t('admin.collectionTypes.contextFields')"
      @remove="confirmDelete"
    />
    <ElPagination
      class="mt-4 justify-end"
      hide-on-single-page
      layout="total, prev, pager, next"
      :total="pag.total.value"
      :page-size="pag.perPage.value"
      :current-page="pag.page.value"
      @current-change="onPageChange"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { collectionTypeApi } from "@/api/client";
import { usePagination } from "@/composables/usePagination";
import { useQueryState } from "@/composables/useQueryState";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useMetaTypes } from "@/stores/metaTypes";
import { useLang } from "@/composables/useLang";
import { typeDescription, typeTitle } from "@/lib/schema";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import AdminTypeList, {
  type AdminTypeRow,
} from "@/components/admin/AdminTypeList.vue";
import { schemaSummary } from "./typeSummary";
import type { CollectionType } from "@/api/types";

const BASE = "/admin/collection-types";

const { t } = useI18n();
const router = useRouter();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const pag = usePagination(collectionTypeApi.list);
// Page de la liste dans l'URL : l'éditeur d'un type y ramène (audit U-029).
const page = useQueryState("page", 1);
pag.goToPage(page.value);
/** Échec du chargement, montré à la place de la liste (audit U-027). */
const loadError = ref<unknown>(null);
const metaTypes = useMetaTypes();
const { lang } = useLang();

const rows = computed<AdminTypeRow[]>(() =>
  pag.data.value.map((it: CollectionType) => ({
    id: it.id,
    title: typeTitle(it, lang.value),
    name: it.name,
    description: typeDescription(it, lang.value),
    ...schemaSummary(it.attributes_schema, lang.value, t),
  })),
);

onMounted(() => load());

function load() {
  loadError.value = null;
  pag.load().catch((e) => (loadError.value = e));
}

function onPageChange(p: number) {
  page.value = p;
  pag.goToPage(p);
  load();
}

async function confirmDelete(row: AdminTypeRow) {
  const ok = await confirm({
    message: t("admin.shared.confirmDelete", { name: row.title }),
    confirmText: t("common.delete"),
    danger: true,
  });
  if (!ok) return;
  try {
    await collectionTypeApi.delete(row.id);
    notifySuccess(t("admin.shared.deleted"));
    metaTypes.invalidate();
    load();
  } catch (e) {
    notifyError(e);
  }
}
</script>
