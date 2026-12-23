<template>
  <!-- Ajout de plusieurs items à une de mes collections (version 1.0, lot 5), en étapes : la collection, les items à
       cocher, puis la quantité et les détails communs. Tout ou rien côté serveur. -->
  <ElDialog
    v-model="visible"
    :title="t('batch.addTitle')"
    width="38rem"
    append-to-body
    :before-close="guard.beforeClose"
    @open="reset"
  >
    <div class="flex flex-col gap-4">
      <h3
        ref="stepHeading"
        tabindex="-1"
        class="font-mono text-xs uppercase tracking-wider text-muted outline-none"
        data-test="batch-step"
      >
        {{ t("collections.add.step", { n: step, total: STEPS.length }) }} ·
        {{ t(`batch.steps.${STEPS[step - 1]}`) }}
      </h3>

      <template v-if="step === 1">
        <AppSpinner v-if="loading" />
        <LoadError v-else-if="loadError" :error="loadError" @retry="reset" />
        <p
          v-else-if="!available.length"
          class="text-sm italic text-muted"
          data-test="batch-no-collection"
        >
          {{ t("batch.noCollection") }}
        </p>
        <CollectionRadioList
          v-else
          v-model="collectionId"
          :collections="available"
        />
      </template>

      <template v-if="step === 2 && collection">
        <p
          v-if="accepted.length < candidates.length"
          class="text-sm text-muted"
          data-test="batch-refused"
        >
          {{ t("batch.refused", candidates.length - accepted.length) }}
        </p>
        <BatchItemPicker
          v-model="checked"
          :candidates="accepted"
          :owned="owned"
          :collection-id="collection.id"
        />
      </template>

      <template v-if="step === 3">
        <p class="text-sm text-muted">
          {{
            t("batch.summary", { n: checked.length, name: collection?.name })
          }}
        </p>
        <div class="flex items-center gap-3">
          <label :for="qtyId" class="text-sm font-medium">{{
            t("batch.copiesEach")
          }}</label>
          <ElInputNumber
            :id="qtyId"
            v-model="quantity"
            :min="1"
            :max="MAX_QUANTITY"
            size="small"
          />
        </div>
        <DynamicForm
          v-if="Object.keys(schema.properties ?? {}).length"
          ref="formRef"
          v-model="attributes"
          :schema="schema"
        />
      </template>
    </div>

    <template #footer>
      <p
        v-if="checked.length > MAX_BATCH"
        role="alert"
        class="mb-2 text-left text-sm text-danger"
        data-test="batch-too-many"
      >
        {{ t("batch.tooMany", { max: MAX_BATCH }) }}
      </p>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        v-if="step > 1"
        data-test="batch-back"
        @click="goTo(step - 1)"
        >{{ t("common.back") }}</ElButton
      >
      <ElButton
        type="primary"
        :disabled="!canGoOn"
        :loading="saving"
        data-test="batch-next"
        @click="next"
      >
        <i
          class="pi mr-2"
          :class="step === 3 ? 'pi-plus' : 'pi-arrow-right'"
          aria-hidden="true"
        ></i>
        {{
          step === 3
            ? t("batch.addCount", checked.length)
            : t("collections.add.next")
        }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { collectionApi, itemApi } from "@/api/client";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useNotify } from "@/composables/useNotify";
import { commonSchema, type BatchCandidate } from "@/lib/batch";
import { acceptedTypeIds, acceptsType } from "@/lib/collections";
import type { Schema } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import DynamicForm from "@/components/common/DynamicForm.vue";
import LoadError from "@/components/common/LoadError.vue";
import BatchItemPicker from "./BatchItemPicker.vue";
import CollectionRadioList from "./CollectionRadioList.vue";
import {
  MAX_BATCH,
  MAX_QUANTITY,
  type Collection,
  type RelatedCollection,
} from "@/api/types";

const STEPS = ["collection", "items", "details"] as const;

const props = withDefaults(
  defineProps<{
    candidates: BatchCandidate[];
    /**
     * Ce que la collection n'a pas est coché d'office. Faux pour des items de toutes sortes (fin d'un import) : ils
     * ne le sont alors que dans une collection qui choisit ses types.
     */
    preselect?: boolean;
  }>(),
  { preselect: true },
);
const emit = defineEmits<{ added: [] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();
const guard = useCloseGuard(
  () => step.value > 1,
  () => (visible.value = false),
);

const qtyId = useId();
const stepHeading = ref<HTMLElement | null>(null);
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const step = ref(1);
const loading = ref(false);
const loadError = ref<unknown>(null);
const saving = ref(false);
const collections = ref<Collection[]>([]);
const owned = ref(new Map<string, RelatedCollection[]>());
const collectionId = ref<string | null>(null);
const checked = ref<string[]>([]);
const quantity = ref(1);
const attributes = ref<Record<string, unknown>>({});

/** Mes collections qui acceptent au moins un des items. */
const available = computed(() =>
  collections.value.filter((c) =>
    props.candidates.some((i) => acceptsType(c, i.typeId)),
  ),
);
const collection = computed(() =>
  collections.value.find((c) => c.id === collectionId.value),
);
const accepted = computed(() => {
  const c = collection.value;
  return c ? props.candidates.filter((i) => acceptsType(c, i.typeId)) : [];
});
const schema = computed(() =>
  commonSchema(collection.value?.collection_type?.attributes_schema as Schema),
);
const canGoOn = computed(() =>
  step.value === 1
    ? !!collection.value
    : checked.value.length > 0 && checked.value.length <= MAX_BATCH,
);

// Une autre collection : d'autres items y manquent, d'autres détails s'y saisissent.
watch(collectionId, () => {
  attributes.value = {};
  const c = collection.value;
  checked.value =
    c && (props.preselect || acceptedTypeIds(c).length > 0)
      ? accepted.value
          .filter((i) => !owned.value.get(i.id)?.some((l) => l.id === c.id))
          .map((i) => i.id)
      : [];
});

async function reset() {
  step.value = 1;
  collectionId.value = null;
  checked.value = [];
  quantity.value = 1;
  attributes.value = {};
  loading.value = true;
  loadError.value = null;
  try {
    const [mine, rows] = await Promise.all([
      collectionApi.list({ per_page: 100 }),
      ownedAmong(props.candidates.map((c) => c.id)),
    ]);
    collections.value = mine.data;
    owned.value = new Map(rows.map((r) => [r.item_id, r.collections]));
  } catch (e) {
    loadError.value = e;
  } finally {
    loading.value = false;
  }
}

/** Par paquets : l'API borne la liste. */
async function ownedAmong(ids: string[]) {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += MAX_BATCH)
    parts.push(ids.slice(i, i + MAX_BATCH));
  return (await Promise.all(parts.map((p) => itemApi.ownedAmong(p)))).flat();
}

/** Change d'étape et place le focus sur son titre : le lecteur d'écran l'annonce. */
async function goTo(n: number) {
  step.value = n;
  await nextTick();
  stepHeading.value?.focus();
}

async function next() {
  if (!canGoOn.value || saving.value) return;
  if (step.value < 3) return goTo(step.value + 1);
  if (!collection.value || (formRef.value && !formRef.value.validate())) return;
  saving.value = true;
  try {
    const { count } = await collectionApi.addItems(collection.value.id, {
      // Dans l'ordre affiché, pas dans celui où les cases ont été cochées.
      item_ids: accepted.value
        .map((c) => c.id)
        .filter((id) => checked.value.includes(id)),
      attributes: attributes.value,
      quantity: quantity.value,
    });
    notifySuccess(
      t("batch.added", { n: count, name: collection.value.name }, count),
    );
    visible.value = false;
    emit("added");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
