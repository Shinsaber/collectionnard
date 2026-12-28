<template>
  <!-- Modifier plusieurs lots (version 1.0, lot 5) : seuls les champs remplis sont écrits dans chacun. -->
  <ElDialog
    v-model="visible"
    :title="t('batch.editTitle', lots.length)"
    width="34rem"
    :before-close="guard.beforeClose"
    append-to-body
    @open="attributes = {}"
  >
    <div class="flex flex-col gap-4">
      <p class="text-sm text-muted">{{ t("batch.editHelp") }}</p>
      <DynamicForm
        ref="formRef"
        v-model="attributes"
        :schema="commonSchema(schema, true)"
      />
    </div>
    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        type="primary"
        :disabled="!Object.keys(filled).length"
        :loading="saving"
        data-test="batch-edit-save"
        @click="save"
      >
        <i class="pi pi-check mr-2" aria-hidden="true"></i>
        {{ t("common.save") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { collectionApi } from "@/api/client";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useNotify } from "@/composables/useNotify";
import { commonSchema, filledAttributes } from "@/lib/batch";
import type { Schema } from "@/lib/schema";
import DynamicForm from "@/components/common/DynamicForm.vue";
import type { CollectionItem } from "@/api/types";

const props = defineProps<{
  collectionId: string;
  schema: Schema | undefined;
  lots: CollectionItem[];
}>();
const emit = defineEmits<{ done: [] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const attributes = ref<Record<string, unknown>>({});
const filled = computed(() => filledAttributes(attributes.value));

// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const guard = useCloseGuard(
  () => !!Object.keys(filled.value).length,
  () => (visible.value = false),
);
const saving = ref(false);

async function save() {
  if (formRef.value && !formRef.value.validate()) return;
  saving.value = true;
  try {
    const { count } = await collectionApi.updateLots(props.collectionId, {
      lot_ids: props.lots.map((l) => l.id),
      attributes: filled.value,
    });
    notifySuccess(t("batch.edited", count));
    visible.value = false;
    emit("done");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
