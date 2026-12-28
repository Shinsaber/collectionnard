<template>
  <!-- Fusionner un doublon (version 1.0, lot 7, admin) : trouver l'autre fiche, puis vérifier avant de valider. L'aperçu
       est une fusion simulée par le serveur. -->
  <ElDialog
    v-model="visible"
    :title="t('merge.title')"
    width="38rem"
    append-to-body
    :before-close="guard.beforeClose"
    @open="reset"
    @opened="picker?.focus()"
  >
    <div class="flex flex-col gap-4">
      <h3
        ref="stepHeading"
        tabindex="-1"
        class="font-mono text-xs uppercase tracking-wider text-muted outline-none"
        data-test="merge-step"
      >
        {{ t("merge.step", { n: step }) }} ·
        {{ t(`merge.steps.${step === 1 ? "find" : "check"}`) }}
      </h3>

      <LoadError v-if="loadError" :error="loadError" @retry="reset" />
      <!-- Gardée montée : « Retour » y revient sans perdre la recherche. -->
      <div v-show="step === 1 && !loadError" class="flex flex-col gap-4">
        <p class="text-sm text-muted">{{ t("merge.help") }}</p>
        <ItemSearchPicker
          ref="picker"
          v-model:selected="duplicate"
          :allowed-type-ids="current ? [current.item_type_id] : undefined"
          :exclude-id="itemId"
          @confirm="next"
        />
      </div>

      <ItemMergePreview
        v-if="step === 2 && current && duplicate && report"
        v-model:keep="keep"
        v-model:from-retired="fromRetired"
        :current="current"
        :duplicate="duplicate"
        :report="report"
      />
    </div>
    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton v-if="step === 2" data-test="merge-back" @click="goTo(1)">{{
        t("common.back")
      }}</ElButton>
      <ElButton
        v-if="step === 1"
        type="primary"
        :disabled="!duplicate"
        :loading="previewing"
        data-test="merge-next"
        @click="next"
      >
        <i class="pi pi-arrow-right mr-2" aria-hidden="true"></i>
        {{ t("merge.preview") }}
      </ElButton>
      <ElButton
        v-else
        type="danger"
        :disabled="previewing || report?.kept_id !== keep"
        :loading="saving"
        data-test="merge-submit"
        @click="submit"
      >
        <i class="pi pi-clone mr-2" aria-hidden="true"></i>
        {{ t("merge.submit") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { mergedAttributes } from "@/lib/merge";
import { itemLabel } from "@/lib/schema";
import LoadError from "@/components/common/LoadError.vue";
import ItemSearchPicker from "@/components/collection/ItemSearchPicker.vue";
import ItemMergePreview from "./ItemMergePreview.vue";
import type { Item, ItemMergeReport } from "@/api/types";

const props = defineProps<{ itemId: string }>();
const emit = defineEmits<{ merged: [keptId: string] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();

const picker = ref<InstanceType<typeof ItemSearchPicker> | null>(null);
const stepHeading = ref<HTMLElement | null>(null);
const step = ref(1);
const current = ref<Item | null>(null);
const duplicate = ref<Item | null>(null);
const keep = ref("");
const fromRetired = ref<string[]>([]);
const report = ref<ItemMergeReport | null>(null);
const loadError = ref<unknown>(null);
const previewing = ref(false);
const saving = ref(false);

const guard = useCloseGuard(
  () => duplicate.value !== null,
  () => (visible.value = false),
);

/** La fiche qui disparaît, selon celle qu'on garde. */
const retired = () =>
  keep.value === current.value?.id ? duplicate.value! : current.value!;

async function reset() {
  step.value = 1;
  duplicate.value = null;
  report.value = null;
  fromRetired.value = [];
  loadError.value = null;
  try {
    current.value = await itemApi.get(props.itemId);
  } catch (e) {
    loadError.value = e;
    return;
  }
  await nextTick(); // le type permis arrive avec la fiche
  await picker.value?.reset(itemLabel(current.value, lang.value));
}

async function goTo(n: number) {
  step.value = n;
  await nextTick();
  stepHeading.value?.focus();
}

/** Aperçu dans le sens choisi ; faux en échec. Une réponse dépassée par un autre choix est ignorée. */
async function preview(): Promise<boolean> {
  const id = keep.value;
  previewing.value = true;
  try {
    const res = await itemApi.merge(id, {
      item_id: retired().id,
      dry_run: true,
    });
    if (id === keep.value) {
      report.value = res;
      fromRetired.value = [];
    }
    return true;
  } catch (e) {
    notifyError(e);
    return false;
  } finally {
    previewing.value = false;
  }
}

async function next() {
  if (!current.value || !duplicate.value || previewing.value) return;
  keep.value = current.value.id;
  if (await preview()) await goTo(2);
}

// L'autre fiche gardée : un nouvel aperçu ; en échec, le choix revient à celui de l'aperçu affiché.
watch(keep, async (id) => {
  if (step.value !== 2 || id === report.value?.kept_id) return;
  if (!(await preview())) keep.value = report.value!.kept_id;
});

async function submit() {
  saving.value = true;
  try {
    await itemApi.merge(keep.value, {
      item_id: retired().id,
      attributes: mergedAttributes(
        report.value!,
        retired().attributes,
        fromRetired.value,
      ),
    });
    notifySuccess(t("merge.done"));
    visible.value = false;
    emit("merged", keep.value);
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
