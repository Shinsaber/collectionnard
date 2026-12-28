<template>
  <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
    <span class="text-muted">{{ label }}</span>
    <template v-if="node">
      <span class="font-medium text-ink" data-test="placement-name">{{
        nodeLabel(node, metaTypes.itemTypes, lang)
      }}</span>
      <span
        v-if="node.role === 'work'"
        class="font-mono text-xs uppercase text-muted"
        >{{ typeName }}</span
      >
      <ElTag v-if="node.status === 'new'" size="small" type="success">{{
        t("admin.external.statuses.new")
      }}</ElTag>
    </template>
    <span v-else class="text-muted">{{
      t("admin.external.placement.none")
    }}</span>
    <ElButton
      size="small"
      text
      bg
      :disabled="busy"
      :aria-label="button"
      @click="emit('change')"
      >{{ t("admin.external.placement.change") }}</ElButton
    >
  </p>
</template>

<script setup lang="ts">
// Œuvre d'une édition, ou univers des œuvres, dans l'aperçu d'un import externe : ce qui est proposé, et de quoi changer.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { nodeLabel } from "@/lib/externalPlan";
import { typeTitle } from "@/lib/schema";
import { useMetaTypes } from "@/stores/metaTypes";
import type { ExternalNode } from "@/api/types";

const props = defineProps<{
  label: string;
  node?: ExternalNode;
  /** Nom accessible du bouton : il se répète à chaque édition. */
  button: string;
  busy?: boolean;
}>();
const emit = defineEmits<{ change: [] }>();

const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();
const typeName = computed(() =>
  typeTitle(
    metaTypes.itemTypes.find((it) => it.id === props.node?.item_type_id),
    lang.value,
  ),
);
</script>
