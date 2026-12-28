<template>
  <!-- Identité d'un méta-type (page TypeEditorView) : identifiant technique, description, et selon la sorte ordre
       d'affichage et type d'avis (items), relations de contexte (avis), types d'item permis (collections),
       extrémités (relations). Le nom en erreur est signalé sous le champ (audit U-042). -->
  <div class="flex flex-col gap-4 rounded-2xl bg-surface p-4.5 shadow-card">
    <h2 class="text-base font-extrabold">
      {{ t("admin.shared.identity") }}
    </h2>
    <div class="flex flex-col gap-1.5">
      <label :for="`${uid}-name`" class="text-[13px] font-bold">{{
        t("admin.shared.technicalName")
      }}</label>
      <ElInput
        :id="`${uid}-name`"
        ref="nameInput"
        v-model="form.name"
        maxlength="100"
        class="font-mono"
        :class="{ 'is-error': !!nameError }"
        :placeholder="namePlaceholder"
        aria-required="true"
        :aria-invalid="nameError ? 'true' : undefined"
        :aria-describedby="
          nameError ? `${uid}-name-error ${uid}-name-help` : `${uid}-name-help`
        "
      />
      <small
        v-if="nameError"
        :id="`${uid}-name-error`"
        class="text-xs text-danger"
        role="alert"
        >{{ nameError }}</small
      >
      <small :id="`${uid}-name-help`" class="text-xs text-muted">{{
        t("admin.shared.technicalNameHelp")
      }}</small>
    </div>
    <div class="flex flex-col gap-1.5">
      <label :for="`${uid}-desc`" class="text-[13px] font-bold">{{
        t("common.description")
      }}</label>
      <ElInput
        :id="`${uid}-desc`"
        v-model="form.description"
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 6 }"
      />
    </div>
    <div v-if="kind === 'item'" class="flex flex-col gap-1.5">
      <label :for="`${uid}-order`" class="text-[13px] font-bold">{{
        t("admin.itemTypes.displayOrder")
      }}</label>
      <ElInputNumber
        :id="`${uid}-order`"
        v-model="form.display_order"
        :min="0"
        :step="10"
        class="w-40!"
        :aria-describedby="`${uid}-order-help`"
      />
      <small :id="`${uid}-order-help`" class="text-xs text-muted">{{
        t("admin.itemTypes.displayOrderHelp")
      }}</small>
    </div>
    <div v-if="kind === 'item'" class="flex flex-col gap-1.5">
      <label :for="`${uid}-review`" class="text-[13px] font-bold">{{
        t("admin.itemTypes.reviewType")
      }}</label>
      <ElSelect
        :id="`${uid}-review`"
        v-model="form.review_type_id"
        clearable
        :value-on-clear="null"
        :placeholder="t('admin.itemTypes.reviewsClosed')"
        :aria-describedby="`${uid}-review-help`"
        data-test="review-type-select"
      >
        <ElOption
          v-for="rt in metaTypes.reviewTypes"
          :key="rt.id"
          :label="typeTitle(rt, lang)"
          :value="rt.id"
        />
      </ElSelect>
      <small :id="`${uid}-review-help`" class="text-xs text-muted">{{
        t("admin.itemTypes.reviewTypeHelp")
      }}</small>
    </div>
    <template v-if="kind === 'review'">
      <div class="flex flex-col gap-1.5">
        <label :for="`${uid}-context`" class="text-[13px] font-bold">{{
          t("admin.reviewTypes.contextRelations")
        }}</label>
        <ElSelect
          :id="`${uid}-context`"
          v-model="form.context_relation_type_ids"
          multiple
          collapse-tags
          collapse-tags-tooltip
          filterable
          :aria-describedby="`${uid}-context-help`"
          data-test="context-relations"
        >
          <ElOption
            v-for="rt in metaTypes.relationTypes"
            :key="rt.id"
            :label="`${typeTitle(rt, lang)} (${rt.name})`"
            :value="rt.id"
          />
        </ElSelect>
        <small :id="`${uid}-context-help`" class="text-xs text-muted">{{
          t("admin.reviewTypes.contextRelationsHelp")
        }}</small>
      </div>
      <div
        v-for="l in LANGS"
        v-show="form.context_relation_type_ids.length > 0"
        :key="l"
        class="flex flex-col gap-1.5"
      >
        <label :for="`${uid}-context-${l}`" class="text-[13px] font-bold">{{
          t("admin.reviewTypes.contextLabel", { lang: l.toUpperCase() })
        }}</label>
        <ElInput
          :id="`${uid}-context-${l}`"
          v-model="form.context_label[l]"
          maxlength="60"
          :placeholder="t('admin.reviewTypes.contextLabelPlaceholder')"
        />
      </div>
    </template>
    <div v-if="kind === 'collection'" class="flex flex-col gap-1.5">
      <label :for="`${uid}-allowed`" class="text-[13px] font-bold">{{
        t("admin.collectionTypes.allowedItemTypes")
      }}</label>
      <ElSelect
        :id="`${uid}-allowed`"
        v-model="form.item_type_ids"
        multiple
        collapse-tags
        collapse-tags-tooltip
        filterable
        :placeholder="t('admin.collectionTypes.allowedItemTypesPlaceholder')"
        :aria-describedby="`${uid}-allowed-help`"
      >
        <ElOption
          v-for="it in metaTypes.itemTypes"
          :key="it.id"
          :label="typeTitle(it, lang)"
          :value="it.id"
        />
      </ElSelect>
      <small :id="`${uid}-allowed-help`" class="text-xs text-muted">{{
        t("admin.collectionTypes.allowedItemTypesHelp")
      }}</small>
    </div>
    <template v-if="kind === 'relation'">
      <div
        v-for="side in sides"
        :key="side.field"
        class="flex flex-col gap-1.5"
      >
        <label :for="`${uid}-${side.field}`" class="text-[13px] font-bold">{{
          side.label
        }}</label>
        <ElSelect
          :id="`${uid}-${side.field}`"
          v-model="form[side.field]"
          multiple
          collapse-tags
          collapse-tags-tooltip
          filterable
          :placeholder="t('admin.relationTypes.choose')"
        >
          <ElOption
            v-for="it in metaTypes.itemTypes"
            :key="it.id"
            :label="typeTitle(it, lang)"
            :value="it.id"
          >
            {{ typeTitle(it, lang) }}
            <span
              v-if="typeTitle(it, lang) !== it.name"
              class="ml-1 font-mono text-xs text-muted"
              >{{ it.name }}</span
            >
          </ElOption>
        </ElSelect>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import type { InputInstance } from "element-plus";
import { useLang } from "@/composables/useLang";
import { useMetaTypes } from "@/stores/metaTypes";
import { typeTitle } from "@/lib/schema";
import { LANGS } from "@/i18n/langs";
import type { TypeForm, TypeKind } from "@/views/admin/typeKinds";

defineProps<{
  kind: TypeKind;
  namePlaceholder: string;
  /** Nom vide ou déjà pris : message sous le champ. */
  nameError?: string;
}>();
const form = defineModel<TypeForm>("form", { required: true });

const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();
const uid = useId();
const nameInput = ref<InputInstance | null>(null);

const sides = computed(() => [
  {
    field: "source_item_type_ids" as const,
    label: t("admin.relationTypes.sourceTypes"),
  },
  {
    field: "target_item_type_ids" as const,
    label: t("admin.relationTypes.targetTypes"),
  },
]);

/** Focus sur le nom, quand l'enregistrement le refuse. */
function focusName() {
  nameInput.value?.focus();
}

defineExpose({ focusName });
</script>
