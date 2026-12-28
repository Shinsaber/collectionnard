<template>
  <!-- Déplacer plusieurs lots vers une autre de mes collections (version 1.0, lot 5) : d'un autre type, elle ne garde
       pas leurs détails, remplacés par ceux saisis ici. Un lot prêté ne va pas où les prêts n'existent pas. -->
  <ElDialog
    v-model="visible"
    :title="t('batch.moveTitle', lots.length)"
    width="34rem"
    append-to-body
    :before-close="guard.beforeClose"
    @open="load"
  >
    <div class="flex flex-col gap-5">
      <AppSpinner v-if="loading" />
      <LoadError v-else-if="loadError" :error="loadError" @retry="load" />
      <p v-else-if="!available.length" class="text-sm italic text-muted">
        {{ t("batch.noDestination") }}
      </p>
      <CollectionRadioList v-else v-model="targetId" :collections="available" />
      <template v-if="target">
        <p
          v-if="staying"
          class="text-sm font-medium text-ink"
          data-test="move-staying"
        >
          {{ t("batch.moveStaying", staying) }}
        </p>
        <template v-if="changesType">
          <p class="text-sm text-ink" data-test="move-loses">
            {{ t("batch.moveLoses") }}
          </p>
          <DynamicForm
            v-if="Object.keys(schema.properties ?? {}).length"
            ref="formRef"
            v-model="attributes"
            :schema="schema"
          />
        </template>
      </template>
    </div>
    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        type="primary"
        :disabled="!target || !moving.length"
        :loading="saving"
        data-test="batch-move-save"
        @click="move"
      >
        <i class="pi pi-arrow-right mr-2" aria-hidden="true"></i>
        {{ t("batch.move") }}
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
import { useNotify } from "@/composables/useNotify";
import { commonSchema } from "@/lib/batch";
import { acceptsType } from "@/lib/collections";
import { lentCopies } from "@/lib/loans";
import { isLendable, type Schema } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import DynamicForm from "@/components/common/DynamicForm.vue";
import LoadError from "@/components/common/LoadError.vue";
import CollectionRadioList from "./CollectionRadioList.vue";
import type { Collection, CollectionItem } from "@/api/types";

const props = defineProps<{
  collection: Collection;
  lots: CollectionItem[];
}>();
const emit = defineEmits<{ done: [] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const loading = ref(false);
const loadError = ref<unknown>(null);
const saving = ref(false);
const collections = ref<Collection[]>([]);
const targetId = ref<string | null>(null);
const attributes = ref<Record<string, unknown>>({});
watch(targetId, () => (attributes.value = {}));
// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const guard = useCloseGuard(
  () => targetId.value !== null,
  () => (visible.value = false),
);

/** Mes autres collections qui acceptent tous les items choisis. */
const available = computed(() =>
  collections.value.filter(
    (c) =>
      c.id !== props.collection.id &&
      props.lots.every((l) => !l.item || acceptsType(c, l.item.item_type_id)),
  ),
);
const target = computed(() =>
  available.value.find((c) => c.id === targetId.value),
);
const changesType = computed(
  () =>
    target.value?.collection_type_id !== props.collection.collection_type_id,
);
const schema = computed(() =>
  commonSchema(target.value?.collection_type?.attributes_schema as Schema),
);
/** Lots qui partent : les lots prêtés restent si la collection choisie n'ouvre pas les prêts. */
const moving = computed(() =>
  isLendable(target.value?.collection_type?.attributes_schema)
    ? props.lots
    : props.lots.filter((l) => lentCopies(l) === 0),
);
const staying = computed(() => props.lots.length - moving.value.length);

async function load() {
  targetId.value = null;
  loading.value = true;
  loadError.value = null;
  try {
    collections.value = await fetchAll(collectionApi.list);
  } catch (e) {
    loadError.value = e;
  } finally {
    loading.value = false;
  }
}

async function move() {
  if (!target.value || (formRef.value && !formRef.value.validate())) return;
  saving.value = true;
  try {
    const { count } = await collectionApi.moveLots(props.collection.id, {
      lot_ids: moving.value.map((l) => l.id),
      collection_id: target.value.id,
      ...(changesType.value ? { attributes: attributes.value } : {}),
    });
    notifySuccess(
      t("batch.moved", { n: count, name: target.value.name }, count),
    );
    visible.value = false;
    emit("done");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
