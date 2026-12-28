<template>
  <!-- Œuvre d'une édition, ou univers des œuvres (version 1.0, lot 8d) : une œuvre de l'aperçu, une nouvelle, ou un item
       du catalogue. Rien n'est écrit ici : l'aperçu est refait avec ce choix. -->
  <ElDialog
    :model-value="visible"
    :title="
      edition
        ? t('admin.external.placement.workTitle', {
            name: nodeLabel(edition, metaTypes.itemTypes, lang),
          })
        : t('admin.external.placement.universeTitle')
    "
    width="36rem"
    :before-close="guard.beforeClose"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="flex flex-col gap-4">
      <p class="text-sm text-muted">
        {{ t(`admin.external.placement.${edition ? "work" : "universe"}Help`) }}
      </p>
      <fieldset class="flex flex-col gap-2">
        <legend class="sr-only">
          {{ t(`admin.external.placement.${edition ? "work" : "universe"}`) }}
        </legend>
        <label
          v-for="o in options"
          :key="o.value"
          class="flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] bg-surface px-3.5 py-2 transition-shadow"
          :class="
            choice === o.value
              ? 'shadow-[0_0_0_2px_var(--c-primary)]'
              : 'shadow-card'
          "
          data-test="placement-option"
        >
          <input
            v-model="choice"
            type="radio"
            :name="uid"
            :value="o.value"
            class="size-5 shrink-0 accent-primary"
          />
          <span class="flex min-w-0 flex-col">
            <span class="text-[15px] font-bold break-words">{{ o.label }}</span>
            <span
              v-if="o.type"
              class="font-mono text-xs uppercase text-muted"
              >{{ o.type }}</span
            >
          </span>
        </label>
      </fieldset>

      <template v-if="choice === NEW">
        <div v-if="edition" class="flex flex-col gap-1">
          <label :for="`${uid}-type`" class="text-sm font-medium">{{
            t("common.type")
          }}</label>
          <ElSelect :id="`${uid}-type`" v-model="typeId">
            <ElOption
              v-for="it in workTypes"
              :key="it.id"
              :label="typeTitle(it, lang)"
              :value="it.id"
            />
          </ElSelect>
        </div>
        <div class="flex flex-col gap-1">
          <label :for="`${uid}-title`" class="text-sm font-medium">{{
            t("admin.external.placement.title")
          }}</label>
          <ElInput :id="`${uid}-title`" v-model="title" @keyup.enter="save" />
        </div>
      </template>
      <ItemSearchPicker
        v-if="choice === CATALOG"
        ref="picker"
        v-model:selected="item"
        :allowed-type-ids="allowedTypeIds"
        @confirm="save"
      />
    </div>
    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        type="primary"
        :disabled="!result || !dirty"
        data-test="placement-apply"
        @click="save"
      >
        <i class="pi pi-check mr-2" aria-hidden="true"></i>
        {{ t("admin.external.placement.apply") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useDirty } from "@/composables/useDirty";
import { useLang } from "@/composables/useLang";
import { nodeLabel, nodeTitle, placementOf, workOf } from "@/lib/externalPlan";
import { typeTitle } from "@/lib/schema";
import { useMetaTypes } from "@/stores/metaTypes";
import ItemSearchPicker from "@/components/collection/ItemSearchPicker.vue";
import type {
  ExternalNode,
  ExternalPlacement,
  ExternalPlan,
  Item,
} from "@/api/types";

/** Choix hors des nœuds de l'aperçu, dont la clé porte toujours « : ». */
const NEW = "new";
const CATALOG = "catalog";
const NONE = "none";

const props = defineProps<{
  visible: boolean;
  plan: ExternalPlan;
  /** Édition à rattacher ; `null` : l'univers des œuvres. */
  edition: ExternalNode | null;
}>();
const emit = defineEmits<{
  "update:visible": [open: boolean];
  save: [choice: ExternalPlacement];
}>();

const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();
const uid = useId();
const picker = ref<InstanceType<typeof ItemSearchPicker> | null>(null);

const choice = ref("");
const typeId = ref("");
const title = ref("");
const item = ref<Item | null>(null);
const { dirty, markClean } = useDirty(() => [
  choice.value,
  typeId.value,
  title.value,
  item.value?.id,
]);
const guard = useCloseGuard(
  () => dirty.value,
  () => emit("update:visible", false),
);

const works = computed(() => props.plan.nodes.filter((n) => n.role === "work"));
const universe = computed(() =>
  props.plan.nodes.find(
    (n) =>
      n.role === "universe" &&
      n.item_type_id === props.plan.placement?.universe_type_id,
  ),
);
/** Ce que l'aperçu propose aujourd'hui. */
const current = computed(() =>
  props.edition ? workOf(props.plan, props.edition) : universe.value,
);
const allowedTypeIds = computed(() =>
  props.edition
    ? (props.plan.placement?.work_type_ids ?? [])
    : [props.plan.placement?.universe_type_id ?? ""],
);
const workTypes = computed(() =>
  metaTypes.itemTypes.filter((it) => allowedTypeIds.value.includes(it.id)),
);

const options = computed(() => {
  const nodes = props.edition
    ? works.value
    : universe.value
      ? [universe.value]
      : [];
  const kind = props.edition ? "newWork" : "newUniverse";
  return [
    ...nodes.map((n) => ({
      value: n.key,
      label: nodeLabel(n, metaTypes.itemTypes, lang.value),
      type: typeTitle(
        metaTypes.itemTypes.find((it) => it.id === n.item_type_id),
        lang.value,
      ),
    })),
    { value: NEW, label: t(`admin.external.placement.${kind}`), type: "" },
    {
      value: CATALOG,
      label: t("admin.external.placement.inCatalog"),
      type: "",
    },
    ...(props.edition
      ? []
      : [
          {
            value: NONE,
            label: t("admin.external.placement.withoutUniverse"),
            type: "",
          },
        ]),
  ];
});

/** Choix à envoyer ; `null` tant qu'il est incomplet. */
const result = computed<ExternalPlacement | null>(() => {
  switch (choice.value) {
    case "":
      return null;
    case NONE:
      return {};
    case CATALOG:
      return item.value ? { item_id: item.value.id } : null;
    case NEW: {
      const text = title.value.trim();
      if (!text) return null;
      return props.edition
        ? { item_type_id: typeId.value, title: text }
        : { title: text };
    }
  }
  const node = props.plan.nodes.find((n) => n.key === choice.value);
  return node ? placementOf(node) : null;
});

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    choice.value = current.value?.key ?? (props.edition ? "" : NONE);
    // Une nouvelle œuvre part du titre de l'édition ; un univers, de celui de la première œuvre.
    const named = props.edition ?? works.value[0];
    title.value = named ? nodeTitle(named, lang.value) : "";
    typeId.value =
      current.value && props.edition
        ? current.value.item_type_id
        : (allowedTypeIds.value[0] ?? "");
    item.value = null;
    markClean();
  },
  { immediate: true },
);
watch(choice, async (c) => {
  item.value = null;
  if (c !== CATALOG) return;
  await nextTick();
  // Type limité aux œuvres, ou à l'univers.
  await picker.value?.reset();
});

function save() {
  if (!result.value || !dirty.value) return;
  emit("save", result.value);
  emit("update:visible", false);
}
</script>
