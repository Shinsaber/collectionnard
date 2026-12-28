<template>
  <ElDialog
    :model-value="visible"
    :title="t('items.addToCollection.title')"
    width="34rem"
    :before-close="guard.beforeClose"
    @update:model-value="$emit('update:visible', $event)"
  >
    <div class="flex flex-col gap-5">
      <AppSpinner v-if="loading" />
      <LoadError v-else-if="error" inset :error="error" @retry="load" />
      <p
        v-else-if="availableCollections.length === 0"
        class="text-sm italic text-muted"
      >
        {{ t("items.addToCollection.empty") }}
      </p>
      <template v-else>
        <CollectionRadioList
          v-model="selectedCollectionId"
          :collections="availableCollections"
        />

        <LotTargetPicker
          v-if="selectedCollectionId"
          v-model:target="target"
          v-model:quantity="quantity"
          :lots="lots"
          :schema="selectedSchema ?? undefined"
        />

        <div
          v-if="
            target === 'new' &&
            selectedSchema &&
            Object.keys(selectedSchema.properties ?? {}).length > 0
          "
          class="flex flex-col gap-3"
        >
          <span
            class="font-mono text-[11px] uppercase tracking-wider text-muted"
            >{{ t("items.addToCollection.contextAttributes") }}</span
          >
          <DynamicForm
            :key="selectedType?.id"
            ref="formRef"
            :schema="selectedSchema"
            :model-value="attrs"
            @update:model-value="attrs = $event"
          />
        </div>
      </template>
    </div>

    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        type="primary"
        :disabled="!selectedCollectionId || !target"
        :loading="saving"
        @click="submit"
      >
        <i class="pi pi-plus mr-2" aria-hidden="true"></i>
        {{ t("common.add") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { collectionApi } from "@/api/client";
import { fetchAll } from "@/lib/fetchAll";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useDirty } from "@/composables/useDirty";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import type { Schema } from "@/lib/schema";
import { addCopies, lotsIn, type LotTarget } from "@/lib/lots";
import { acceptsType } from "@/lib/collections";
import AppSpinner from "@/components/common/AppSpinner.vue";
import DynamicForm from "@/components/common/DynamicForm.vue";
import LoadError from "@/components/common/LoadError.vue";
import CollectionRadioList from "@/components/collection/CollectionRadioList.vue";
import LotTargetPicker from "@/components/collection/LotTargetPicker.vue";
import type { Collection, Item, ItemCollectionMembership } from "@/api/types";

const props = defineProps<{
  visible: boolean;
  item: Item;
  /** Lots de l'item dans mes collections : ajouter à une collection qui le contient déjà demande quel lot augmenter (P7-1). */
  memberships: ItemCollectionMembership[];
}>();

const emit = defineEmits<{
  "update:visible": [value: boolean];
  added: [];
}>();

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();

const collections = ref<Collection[]>([]);
const selectedCollectionId = ref<string | null>(null);
const attrs = ref<Record<string, unknown>>({});
const saving = ref(false);
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const target = ref<LotTarget>("");
const quantity = ref(1);

// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const { dirty, markClean } = useDirty(() => [
  selectedCollectionId.value,
  quantity.value,
  attrs.value,
]);
const guard = useCloseGuard(
  () => dirty.value,
  () => emit("update:visible", false),
);
/** Lots de l'item dans la collection choisie. */
const lots = computed(() =>
  selectedCollectionId.value
    ? lotsIn(props.memberships, selectedCollectionId.value)
    : [],
);
// Nouvelle collection choisie : sans lot de l'item, un nouveau lot ; sinon, choix explicite.
watch(selectedCollectionId, () => {
  target.value = lots.value.length ? "" : "new";
});

// Collections qui acceptent le type de l'item (P7-1b ; celles qui le contiennent déjà comprises, P7-1).
const availableCollections = computed(() =>
  collections.value.filter((c) => acceptsType(c, props.item.item_type_id)),
);

const selectedType = computed(
  () =>
    collections.value.find((c) => c.id === selectedCollectionId.value)
      ?.collection_type,
);
const selectedSchema = computed(
  () => (selectedType.value?.attributes_schema as Schema | undefined) ?? null,
);
// Les détails saisis suivent d'une collection à l'autre du même type ; un autre type les refuserait (audit Q-041).
watch(
  () => selectedType.value?.id,
  () => (attrs.value = {}),
);

const { loading, error, load } = useLoad(async () => {
  collections.value = [];
  const mine = await fetchAll(collectionApi.list);
  return () => (collections.value = mine);
});

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    selectedCollectionId.value = null;
    attrs.value = {};
    quantity.value = 1;
    markClean();
    load();
  },
);

async function submit() {
  if (!selectedCollectionId.value || !target.value) return;
  if (target.value === "new" && formRef.value && !formRef.value.validate())
    return;
  saving.value = true;
  try {
    await addCopies(
      selectedCollectionId.value,
      props.item.id,
      target.value,
      quantity.value,
      attrs.value,
      lots.value,
    );
    notifySuccess(t("items.addToCollection.added"));
    emit("update:visible", false);
    emit("added");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
