<template>
  <div>
    <!-- Bureau / tablette : tableau ; un clic sur la ligne ouvre l'éditeur. -->
    <div
      class="hidden overflow-hidden rounded-2xl bg-surface shadow-card md:block"
    >
      <ElTable
        v-loading="loading"
        :data="rows"
        row-key="id"
        highlight-current-row
        class="cursor-pointer"
        @row-click="(row: AdminTypeRow) => router.push(editorOf(row.id))"
      >
        <ElTableColumn
          v-if="hasOrder"
          :label="t('admin.itemTypes.order')"
          width="80"
          align="right"
        >
          <template #default="{ row }">
            <span class="font-mono text-[13px] text-muted">{{
              (row as AdminTypeRow).order
            }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn :label="t('common.type')" min-width="160">
          <template #default="{ row }">
            <div class="flex flex-col gap-0.5 py-1">
              <RouterLink
                :to="editorOf((row as AdminTypeRow).id)"
                class="flex items-center text-[15px] font-bold text-ink hover:text-link pointer-coarse:min-h-11"
                @click.stop
                >{{ (row as AdminTypeRow).title }}</RouterLink
              >
              <span class="font-mono text-xs text-muted">{{
                (row as AdminTypeRow).name
              }}</span>
            </div>
          </template>
        </ElTableColumn>
        <ElTableColumn :label="t('common.description')" min-width="160">
          <template #default="{ row }">
            <span class="text-sm">{{ (row as AdminTypeRow).description }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn :label="summaryLabel" min-width="180">
          <template #default="{ row }">
            <span class="text-[13px] text-muted">
              <b class="font-semibold text-ink">{{
                countText(row as AdminTypeRow)
              }}</b>
              {{ (row as AdminTypeRow).summary }}
            </span>
          </template>
        </ElTableColumn>
        <ElTableColumn width="120" align="right">
          <template #header>
            <span class="sr-only">{{ t("common.actions") }}</span>
          </template>
          <template #default="{ row }">
            <div class="flex justify-end gap-1">
              <ElButton
                text
                circle
                :aria-label="
                  t('common.labelled', {
                    label: t('common.edit'),
                    value: (row as AdminTypeRow).title,
                  })
                "
                @click.stop="router.push(editorOf((row as AdminTypeRow).id))"
              >
                <i class="pi pi-pencil" aria-hidden="true"></i>
              </ElButton>
              <ElButton
                text
                circle
                type="danger"
                :aria-label="
                  t('common.labelled', {
                    label: t('common.delete'),
                    value: (row as AdminTypeRow).title,
                  })
                "
                @click.stop="emit('remove', row as AdminTypeRow)"
              >
                <i class="pi pi-trash" aria-hidden="true"></i>
              </ElButton>
            </div>
          </template>
        </ElTableColumn>
      </ElTable>
    </div>

    <!-- Mobile : cartes-liens vers l'éditeur -->
    <ul v-loading="loading" class="flex flex-col gap-2.5 md:hidden">
      <li v-for="row in rows" :key="row.id">
        <RouterLink
          :to="editorOf(row.id)"
          class="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-3.5 py-3 text-ink shadow-card"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <div class="flex items-baseline gap-2">
              <span
                v-if="row.order !== undefined"
                class="font-mono text-xs text-muted"
                :title="t('admin.itemTypes.displayOrder')"
                >#{{ row.order }}</span
              >
              <span class="text-base font-bold">{{ row.title }}</span>
              <span class="truncate font-mono text-xs text-muted">{{
                row.name
              }}</span>
            </div>
            <span class="truncate text-[13px] text-muted"
              >{{ countText(row) }} {{ row.summary }}</span
            >
          </div>
          <i class="pi pi-angle-right text-muted" aria-hidden="true"></i>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

/** Ligne de la liste d'un méta-type, déjà mise en forme par la vue. */
export interface AdminTypeRow {
  id: string;
  /** Nom affiché (x-title), et identifiant technique. */
  title: string;
  name: string;
  description: string;
  /** « 10 champs » ; `summary` détaille (libellés, types source → cible…). */
  countLabel: string;
  summary: string;
  /** Ordre d'affichage (types d'item seulement). */
  order?: number;
}

const props = defineProps<{
  rows: AdminTypeRow[];
  loading: boolean;
  /** Liste des types : l'éditeur est `${basePath}/:id`. */
  basePath: string;
  summaryLabel: string;
}>();
const emit = defineEmits<{ remove: [row: AdminTypeRow] }>();

const { t } = useI18n();
/** Compte d'un type, suivi de deux-points quand un résumé le détaille. */
const countText = (row: AdminTypeRow) =>
  row.summary ? t("common.colon", { label: row.countLabel }) : row.countLabel;
const router = useRouter();
const route = useRoute();

/** Éditeur d'un type ; la page de la liste l'accompagne (`from`) pour y revenir (audit U-029). */
function editorOf(id: string) {
  const page = route.query.page;
  return { path: `${props.basePath}/${id}`, query: page ? { from: page } : {} };
}
// Colonne « Ordre » pour les seules sortes qui en ont un (types d'item).
const hasOrder = computed(() => props.rows.some((r) => r.order !== undefined));
</script>
