<template>
  <!-- Actions au-dessus des relations d'une fiche : ajouter ses parties (tomes, saisons, pistes : relations de
       composition) à une collection, d'un coup (version 1.0, lot 5), et créer une relation. -->
  <div v-if="hasParts || canEdit" class="flex flex-wrap justify-end gap-2">
    <ElButton
      v-if="hasParts"
      class="ml-0!"
      :loading="loading"
      data-test="add-parts"
      @click="open"
    >
      <i class="pi pi-list-check mr-2" aria-hidden="true"></i>
      {{ t("batch.addParts") }}…
    </ElButton>
    <ElButton v-if="canEdit" class="ml-0!" @click="emit('create')">
      <i class="pi pi-plus mr-2" aria-hidden="true"></i>
      {{ t("items.detail.createRelation") }}
    </ElButton>
    <BatchAddDialog
      v-model:visible="visible"
      :candidates="parts"
      @added="emit('added')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { useParts } from "@/composables/useParts";
import { partRelationTypes, partsOf, type BatchCandidate } from "@/lib/batch";
import { useMetaTypes } from "@/stores/metaTypes";
import BatchAddDialog from "@/components/collection/BatchAddDialog.vue";
import type { Item, ItemRelation } from "@/api/types";

const props = defineProps<{
  item: Item;
  /** Relations affichées (une page). */
  relations: ItemRelation[];
  total: number;
  /** Droit d'écrire dans le catalogue. */
  canEdit: boolean;
}>();
const emit = defineEmits<{ create: []; added: [] }>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
const { loadParts } = useParts();
const metaTypes = useMetaTypes();
const visible = ref(false);
const loading = ref(false);
const parts = ref<BatchCandidate[]>([]);

const types = computed(() =>
  partRelationTypes(metaTypes.relationTypes, props.item.item_type_id),
);
/** Une partie sur la page affichée, ou d'autres pages qui peuvent en contenir. */
const hasParts = computed(
  () =>
    types.value.length > 0 &&
    (props.total > props.relations.length ||
      partsOf(props.relations, props.item.id, lang.value).length > 0),
);

async function open() {
  loading.value = true;
  try {
    parts.value = await loadParts(props.item);
    visible.value = true;
  } catch (e) {
    notifyError(e, t("items.detail.relationsUnavailable"));
  } finally {
    loading.value = false;
  }
}
</script>
