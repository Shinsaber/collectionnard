<template>
  <!-- Étape « Trouver » de l'ajout d'un item (audit U-003) : type, recherche, scanner, puis les résultats en cartes
       radio natives. Tab entre dans le groupe, les flèches passent d'un résultat à l'autre, Entrée valide. -->
  <div class="flex flex-col gap-4">
    <div v-if="allowedTypes.length" class="flex flex-col gap-1">
      <label :for="`${uid}-type`" class="text-sm font-medium">{{
        t("common.type")
      }}</label>
      <ElSelect :id="`${uid}-type`" v-model="typeFilter" @change="search">
        <ElOption
          v-for="it in allowedTypes"
          :key="it.id"
          :label="typeTitle(it, lang)"
          :value="it.id"
        />
      </ElSelect>
    </div>
    <div class="flex flex-col gap-1">
      <label :for="`${uid}-search`" class="text-sm font-medium">{{
        t("collections.detail.searchItem")
      }}</label>
      <div class="flex gap-2" data-test="search-row">
        <ElInput
          :id="`${uid}-search`"
          ref="input"
          v-model="text"
          :placeholder="t('collections.detail.searchPlaceholder')"
          clearable
          @keyup.enter="search"
        />
        <ElButton
          class="field-btn"
          :aria-label="t('common.search')"
          @click="search"
        >
          <i class="pi pi-search" aria-hidden="true"></i>
        </ElButton>
        <ScanButton @detected="onScanned" />
      </div>
      <p role="status" class="text-sm text-muted" data-test="search-status">
        {{ status }}
      </p>
    </div>

    <fieldset v-if="results.length" class="flex flex-col gap-2">
      <legend class="sr-only">{{ t("collections.add.results") }}</legend>
      <label
        v-for="item in results"
        :key="item.id"
        class="flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] bg-surface px-3.5 py-2 transition-shadow"
        :class="
          selected?.id === item.id
            ? 'shadow-[0_0_0_2px_var(--c-primary)]'
            : 'shadow-card'
        "
        data-test="search-result"
      >
        <input
          type="radio"
          :name="uid"
          :value="item.id"
          :checked="selected?.id === item.id"
          class="size-5 shrink-0 accent-primary"
          @change="selected = item"
          @keydown.enter.prevent="emit('confirm')"
        />
        <ItemCover :item="item" :label="itemLabel(item, lang)" :width="32" />
        <span class="flex min-w-0 flex-col">
          <span class="text-[15px] font-bold break-words">{{
            itemLabel(item, lang)
          }}</span>
          <span class="font-mono text-xs uppercase text-muted">{{
            typeTitle(item.item_type, lang) || "?"
          }}</span>
        </span>
      </label>
    </fieldset>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi } from "@/api/client";
import { useLang } from "@/composables/useLang";
import { useLatest } from "@/composables/useLatest";
import { useNotify } from "@/composables/useNotify";
import { useMetaTypes } from "@/stores/metaTypes";
import { itemLabel, typeTitle } from "@/lib/schema";
import ScanButton from "@/components/common/ScanButton.vue";
import ItemCover from "@/components/item/ItemCover.vue";
import type { Item } from "@/api/types";

const PER_PAGE = 10;

const props = defineProps<{
  /** Types d'item permis par le CollectionType (vide = tous). */
  allowedTypeIds?: string[];
  /** Item absent des résultats : on ne fusionne pas une fiche avec elle-même. */
  excludeId?: string;
}>();
/** Item choisi ; toute nouvelle recherche l'efface (audit U-004). */
const selected = defineModel<Item | null>("selected", { required: true });
const emit = defineEmits<{ confirm: [] }>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
const metaTypes = useMetaTypes();
const uid = useId();
const input = ref<{ focus: () => void } | null>(null);

// Types permis, dans l'ordre d'affichage (celui de la liste des types).
const allowedTypes = computed(() =>
  metaTypes.itemTypes.filter((it) => props.allowedTypeIds?.includes(it.id)),
);
const typeFilter = ref<string>();
const text = ref("");
const results = ref<Item[]>([]);
const total = ref(0);
/** Texte de la dernière recherche aboutie ; `null` avant toute recherche. */
const searched = ref<string | null>(null);

/** Annonce de la recherche : nombre de résultats, aucun résultat, ou de quoi affiner. */
const status = computed(() => {
  const search = searched.value;
  if (search === null) return "";
  const n = results.value.length;
  if (n === 0) return t("collections.detail.noMatch", { search });
  if (total.value > n)
    return t("collections.add.refine", { shown: n, total: total.value });
  return search
    ? t("collections.add.found", { n, search }, n)
    : t("collections.add.foundAll", { n }, n);
});

const begin = useLatest();

async function search() {
  const isLast = begin();
  // Audit U-004 : chaque recherche repart de résultats neufs et sans choix.
  results.value = [];
  total.value = 0;
  searched.value = null;
  selected.value = null;
  const q = text.value;
  try {
    const res = await itemApi.list({
      search: q,
      per_page: PER_PAGE,
      ...(typeFilter.value ? { item_type_id: typeFilter.value } : {}),
    });
    if (!isLast()) return; // une recherche plus récente est partie (audit Q-040)
    results.value = res.data.filter((i) => i.id !== props.excludeId);
    total.value = res.total - (res.data.length - results.value.length);
    searched.value = q;
  } catch (e) {
    if (isLast()) notifyError(e, t("collections.detail.searchFailed"));
  }
}

/** Code-barres lu (lot M2) : cherché comme du texte, les identifiants sont indexés. */
function onScanned(code: string) {
  text.value = code;
  void search();
}

/** Ouverture du dialogue : recherche vide ou proposée (lancée d'office), premier type permis. */
async function reset(initial = "") {
  begin(); // la recherche d'avant ne revient pas
  text.value = initial;
  results.value = [];
  total.value = 0;
  searched.value = null;
  typeFilter.value = undefined;
  if (props.allowedTypeIds?.length) {
    await metaTypes.loadItemTypes().catch((e) => notifyError(e));
    typeFilter.value = allowedTypes.value[0]?.id;
  }
  if (initial) await search();
}

defineExpose({ reset, focus: () => input.value?.focus() });
</script>
