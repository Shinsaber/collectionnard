<template>
  <!-- Prêts d'un lot (P7-3) : en cours, puis l'historique des prêts rendus, par pages (audit Q-020). -->
  <ElDialog
    v-model="visible"
    :title="t('loans.loansTitle', { label })"
    width="40rem"
    @open="open"
    @closed="changed && emit('changed')"
  >
    <AppSpinner v-if="loading" />
    <LoadError v-else-if="error" inset :error="error" @retry="load" />
    <p v-else-if="loans.length === 0" class="text-sm text-muted">
      {{ t("loans.noneLot") }}
    </p>
    <div v-else class="flex flex-col gap-4">
      <section v-for="g in groups" :key="g.key" class="flex flex-col gap-2">
        <h3 class="text-sm font-bold">{{ g.title }}</h3>
        <ul class="flex flex-col gap-2">
          <LoanCard
            v-for="l in g.list"
            :key="l.id"
            :loan="l"
            @changed="onChanged"
          />
        </ul>
      </section>
      <ElPagination
        class="justify-end"
        hide-on-single-page
        layout="prev, pager, next"
        :total="total"
        :page-size="perPage"
        :current-page="page"
        data-test="lot-loans-pager"
        @current-change="onPage"
      />
    </div>
    <template #footer>
      <ElButton @click="visible = false">{{ t("common.close") }}</ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { loanApi } from "@/api/client";
import { useLoad } from "@/composables/useLoad";
import { usePagination } from "@/composables/usePagination";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import LoanCard from "@/components/loans/LoanCard.vue";
import type { CollectionItem, Loan } from "@/api/types";

const props = defineProps<{
  collectionId: string;
  lot: CollectionItem | null;
  label: string;
}>();
/** À la fermeture, si un prêt a changé : la liste de la collection se recharge (drapeaux). */
const emit = defineEmits<{ changed: [] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const {
  data: loans,
  total,
  page,
  perPage,
  load: fetchPage,
  goToPage,
} = usePagination<Loan>((params) =>
  loanApi.listLot(props.collectionId, props.lot!.id, params),
);
const changed = ref(false);

const groups = computed(() =>
  [
    {
      key: "active",
      title: t("loans.active"),
      list: loans.value.filter((l) => !l.returned_at),
    },
    {
      key: "history",
      title: t("loans.history"),
      list: loans.value.filter((l) => l.returned_at),
    },
  ].filter((g) => g.list.length > 0),
);

function open() {
  changed.value = false;
  goToPage(1);
  load();
}

const { loading, error, load } = useLoad(async () => {
  if (!props.lot) return;
  if (!(await fetchPage())) return;
  // Dernier prêt de la page supprimé : on revient à la précédente.
  if (loans.value.length === 0 && page.value > 1) {
    goToPage(page.value - 1);
    await fetchPage();
  }
});

function onPage(p: number) {
  goToPage(p);
  load();
}

function onChanged() {
  changed.value = true;
  load();
}
</script>
