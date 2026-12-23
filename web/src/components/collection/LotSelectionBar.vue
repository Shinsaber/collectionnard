<template>
  <!-- Actions sur les lots cochés d'une collection (version 1.0, lot 5), collées au bas de l'écran pendant la
       sélection, au-dessus de la barre d'onglets sous `lg`. -->
  <div
    role="region"
    :aria-label="t('batch.actions')"
    class="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-bar px-4 py-2.5 shadow-bar-up lg:bottom-4"
    data-selection-bar
  >
    <span
      role="status"
      class="text-sm font-semibold max-sm:w-full"
      data-test="selection-count"
      >{{ t("batch.selected", selection.count) }}</span
    >
    <div class="flex flex-wrap gap-2 sm:ml-auto">
      <ElButton
        v-if="editable"
        :disabled="!usable"
        data-test="selection-edit"
        @click="editVisible = true"
        >{{ t("batch.edit") }}</ElButton
      >
      <ElButton
        :disabled="!usable"
        data-test="selection-move"
        @click="moveVisible = true"
        >{{ t("batch.move") }}</ElButton
      >
      <ElButton
        type="danger"
        plain
        :disabled="!usable"
        data-test="selection-remove"
        @click="remove"
        >{{ t("collections.detail.remove") }}</ElButton
      >
    </div>
    <p
      v-if="selection.count > MAX_BATCH"
      role="alert"
      class="w-full text-sm text-danger"
    >
      {{ t("batch.tooMany", { max: MAX_BATCH }) }}
    </p>
    <LotBatchEditDialog
      v-model:visible="editVisible"
      :collection-id="collection.id"
      :schema="schema"
      :lots="lots"
      @done="done"
    />
    <LotBatchMoveDialog
      v-model:visible="moveVisible"
      :collection="collection"
      :lots="lots"
      @done="done"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { collectionApi } from "@/api/client";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import type { LotSelection } from "@/composables/useLotSelection";
import { useNotify } from "@/composables/useNotify";
import { commonSchema } from "@/lib/batch";
import { lentCopies } from "@/lib/loans";
import type { Schema } from "@/lib/schema";
import LotBatchEditDialog from "./LotBatchEditDialog.vue";
import LotBatchMoveDialog from "./LotBatchMoveDialog.vue";
import { MAX_BATCH, type Collection } from "@/api/types";

const props = defineProps<{
  collection: Collection;
  selection: LotSelection;
}>();
/** Des lots ont changé : la page recharge sa liste. */
const emit = defineEmits<{ changed: [] }>();

const { t } = useI18n();
const { confirm } = useConfirmDialog();
const { notifyError, notifySuccess, notifyWarning } = useNotify();
const editVisible = ref(false);
const moveVisible = ref(false);

const lots = computed(() => [...props.selection.lots.values()]);
const usable = computed(
  () => lots.value.length > 0 && lots.value.length <= MAX_BATCH,
);
const schema = computed(
  () => props.collection.collection_type?.attributes_schema as Schema,
);
/** Un type de collection sans attribut commun n'a rien à modifier en groupe. */
const editable = computed(
  () => Object.keys(commonSchema(schema.value).properties ?? {}).length > 0,
);

function done() {
  props.selection.setActive(false);
  emit("changed");
}

/** Un lot prêté reste : ses prêts partiraient avec lui. */
async function remove() {
  const free = lots.value.filter((l) => lentCopies(l) === 0);
  const lent = lots.value.length - free.length;
  if (!free.length) {
    notifyWarning(t("batch.allLent"));
    return;
  }
  const ok = await confirm({
    message: [
      t("batch.confirmRemove", free.length),
      lent ? t("batch.lentKept", lent) : "",
    ]
      .filter(Boolean)
      .join(" "),
    confirmText: t("collections.detail.remove"),
    danger: true,
  });
  if (!ok) return;
  try {
    const { count } = await collectionApi.removeLots(
      props.collection.id,
      free.map((l) => l.id),
    );
    notifySuccess(t("batch.removed", count));
    done();
  } catch (e) {
    notifyError(e);
  }
}
</script>
