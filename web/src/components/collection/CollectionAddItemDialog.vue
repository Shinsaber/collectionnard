<template>
  <!-- Ajout d'un item à une collection, en étapes (audit U-003, demande du mainteneur) : trouver l'item, choisir le
       lot et le nombre d'exemplaires, puis les détails d'un nouveau lot si le type de collection en a. -->
  <ElDialog
    v-model="visible"
    :title="t('collections.detail.addItem')"
    width="34rem"
    :before-close="guard.beforeClose"
    @open="reset"
    @opened="picker?.focus()"
  >
    <div class="flex flex-col gap-4">
      <h3
        ref="stepHeading"
        tabindex="-1"
        class="font-mono text-xs uppercase tracking-wider text-muted outline-none"
        data-test="add-step"
      >
        {{ t("collections.add.step", { n: step, total: stepCount }) }} ·
        {{ t(`collections.add.steps.${STEP_NAMES[step - 1]}`) }}
      </h3>

      <!-- Gardée montée : « Changer » y revient sans perdre la recherche. -->
      <ItemSearchPicker
        v-show="step === 1"
        ref="picker"
        v-model:selected="selectedItem"
        :allowed-type-ids="allowedTypeIds"
        @confirm="next"
      />

      <template v-if="step === 2 && selectedItem">
        <div
          class="flex items-center gap-3 rounded-[14px] bg-bar p-3"
          data-test="chosen-item"
        >
          <ItemCover
            :item="selectedItem"
            :label="itemLabel(selectedItem, lang)"
            :width="40"
          />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-[15px] font-bold break-words">{{
              itemLabel(selectedItem, lang)
            }}</span>
            <span class="font-mono text-xs uppercase text-muted">{{
              typeTitle(selectedItem.item_type, lang) || "?"
            }}</span>
          </span>
          <ElButton text data-test="change-item" @click="goTo(1)">{{
            t("collections.add.change")
          }}</ElButton>
        </div>
        <LotTargetPicker
          v-model:target="target"
          v-model:quantity="quantity"
          :lots="lots"
          :schema="schema"
        />
      </template>

      <DynamicForm
        v-if="step === 3 && schema"
        ref="formRef"
        v-model="attributes"
        :schema="schema"
      />
    </div>
    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton v-if="step > 1" data-test="step-back" @click="goTo(step - 1)">{{
        t("common.back")
      }}</ElButton>
      <ElButton
        type="primary"
        :disabled="!canGoOn"
        :loading="saving || loadingLots"
        data-test="step-next"
        @click="next"
      >
        <i
          class="pi mr-2"
          :class="isLast ? 'pi-plus' : 'pi-arrow-right'"
          aria-hidden="true"
        ></i>
        {{ isLast ? t("common.add") : t("collections.add.next") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { itemLabel, typeTitle, type Schema } from "@/lib/schema";
import { addCopies, lotsIn, type LotTarget } from "@/lib/lots";
import DynamicForm from "@/components/common/DynamicForm.vue";
import ItemCover from "@/components/item/ItemCover.vue";
import ItemSearchPicker from "./ItemSearchPicker.vue";
import LotTargetPicker from "./LotTargetPicker.vue";
import type { Item, ItemCollectionMembership } from "@/api/types";

const STEP_NAMES = ["find", "copies", "details"] as const;

const props = defineProps<{
  collectionId: string;
  /** Schéma du CollectionType : attributs contextuels saisis à l'ajout. */
  schema: Schema | undefined;
  /** Types d'item permis par le CollectionType (vide = tous). */
  allowedTypeIds?: string[];
}>();
const emit = defineEmits<{ added: [] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
// Un choix fait se perdrait à la fermeture : elle est alors confirmée.
const guard = useCloseGuard(
  () => selectedItem.value !== null,
  () => (visible.value = false),
);

const picker = ref<InstanceType<typeof ItemSearchPicker> | null>(null);
const stepHeading = ref<HTMLElement | null>(null);
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const step = ref(1);
const selectedItem = ref<Item | null>(null);
const attributes = ref<Record<string, unknown>>({});
const saving = ref(false);
const loadingLots = ref(false);
/** Lots de l'item choisi dans cette collection : l'ajouter de nouveau demande quel lot augmenter (P7-1). */
const lots = ref<ItemCollectionMembership[]>([]);
const target = ref<LotTarget>("");
const quantity = ref(1);

/** Détails : seulement pour un nouveau lot, et si le type de collection a des attributs. */
const hasDetails = computed(
  () => Object.keys(props.schema?.properties ?? {}).length > 0,
);
const stepCount = computed(() =>
  hasDetails.value && (target.value === "new" || target.value === "") ? 3 : 2,
);
const isLast = computed(() => step.value === stepCount.value);
const canGoOn = computed(() =>
  step.value === 1
    ? selectedItem.value !== null
    : step.value === 3 || !!target.value,
);

// Un autre item choisi : ses lots restent à charger, plus rien n'est décidé.
watch(selectedItem, () => {
  lots.value = [];
  target.value = "";
});

/** Change d'étape et place le focus sur son titre : le lecteur d'écran l'annonce. */
async function goTo(n: number) {
  step.value = n;
  await nextTick();
  stepHeading.value?.focus();
}

async function next() {
  if (!canGoOn.value || saving.value || loadingLots.value) return;
  if (step.value === 1) {
    if (await loadLots()) await goTo(2);
  } else if (!isLast.value) await goTo(3);
  else await addItem();
}

/** Lots de l'item choisi dans la collection ; aucun : un nouveau lot d'office. */
async function loadLots(): Promise<boolean> {
  const item = selectedItem.value;
  if (!item) return false;
  loadingLots.value = true;
  try {
    lots.value = lotsIn(await itemApi.collections(item.id), props.collectionId);
    target.value = lots.value.length ? "" : "new";
    return true;
  } catch (e) {
    notifyError(e);
    return false;
  } finally {
    loadingLots.value = false;
  }
}

async function reset() {
  step.value = 1;
  selectedItem.value = null;
  attributes.value = {};
  lots.value = [];
  target.value = "";
  quantity.value = 1;
  await picker.value?.reset();
}

async function addItem() {
  if (!selectedItem.value || !target.value) return;
  if (target.value === "new" && formRef.value && !formRef.value.validate())
    return;
  saving.value = true;
  try {
    await addCopies(
      props.collectionId,
      selectedItem.value.id,
      target.value,
      quantity.value,
      attributes.value,
      lots.value,
    );
    notifySuccess(t("collections.detail.itemAdded"));
    visible.value = false;
    emit("added");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
