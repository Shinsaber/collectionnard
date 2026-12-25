<template>
  <!-- Ce qui manque à un groupe de ma collection (version 1.0, lot 6) : le compléter, ou le souhaiter. -->
  <LoadError v-if="loadError" :error="loadError" @retry="load" />
  <div
    v-else-if="places.length"
    class="flex flex-col gap-3 rounded-2xl bg-soft px-4 py-3"
    data-test="group-missing"
  >
    <p class="text-sm font-semibold">
      {{ t("groups.missing", places.length) }}
    </p>
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <li
        v-for="[m, ...others] in places.slice(0, SHOWN)"
        :key="m!.id"
        class="min-w-0"
      >
        <RouterLink
          :to="`/items/${m!.id}`"
          class="inline-flex min-h-6 items-center break-words text-link pointer-coarse:min-h-11"
          >{{ m!.label }}</RouterLink
        >
        <span v-if="others.length" class="text-muted">
          {{ t("groups.versions", others.length + 1) }}</span
        >
      </li>
      <li v-if="places.length > SHOWN" class="self-center text-muted">
        {{ t("groups.more", { n: places.length - SHOWN }) }}
      </li>
    </ul>
    <div class="flex flex-wrap gap-2">
      <ElButton
        v-if="completable.length"
        class="ml-0!"
        data-test="group-complete"
        @click="openDialog(false)"
      >
        <i class="pi pi-list-check mr-2" aria-hidden="true"></i>
        {{ t("groups.complete") }}…
      </ElButton>
      <ElButton
        v-if="!isReservable(collection.collection_type?.attributes_schema)"
        class="ml-0!"
        data-test="group-wish"
        @click="openDialog(true)"
      >
        <i class="pi pi-heart mr-2" aria-hidden="true"></i>
        {{ t("groups.wish") }}…
      </ElButton>
    </div>
    <BatchAddDialog
      v-model:visible="dialogVisible"
      :candidates="wishing ? missing : completable"
      :into="wishing ? undefined : collection"
      :wishlists="wishing"
      :title="
        wishing
          ? t('groups.wishTitle')
          : t('groups.completeTitle', { name: collection.name })
      "
      @added="onAdded"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { ownedAmong, useParts } from "@/composables/useParts";
import { missingPlaces, type BatchCandidate } from "@/lib/batch";
import { acceptsType } from "@/lib/collections";
import { isReservable } from "@/lib/schema";
import LoadError from "@/components/common/LoadError.vue";
import BatchAddDialog from "./BatchAddDialog.vue";
import type { Collection, StatsItem } from "@/api/types";

/** Nombre de manquants nommés ; les autres sont comptés. */
const SHOWN = 20;

const props = defineProps<{
  parent: StatsItem;
  collection: Collection;
  version: number;
}>();
const emit = defineEmits<{ added: [] }>();

const { t } = useI18n();
const { loadParts } = useParts();
/** Places vides : les versions qui peuvent remplir chacune (un tome, son collector). */
const places = ref<BatchCandidate[][]>([]);
const missing = computed(() => places.value.flat());
const loadError = ref<unknown>(null);
const dialogVisible = ref(false);
const wishing = ref(false);

/** Ceux que la collection accepte : les autres ne peuvent qu'être souhaités. */
const completable = computed(() =>
  missing.value.filter((m) => acceptsType(props.collection, m.typeId)),
);

let last = 0;
async function load() {
  const call = ++last;
  loadError.value = null;
  try {
    const parts = await loadParts(props.parent);
    const rows = await ownedAmong(parts.map((p) => p.id));
    if (call !== last) return;
    const here = new Set(
      rows
        .filter((r) => r.collections.some((c) => c.id === props.collection.id))
        .map((r) => r.item_id),
    );
    places.value = missingPlaces(parts, (p) => here.has(p.id));
  } catch (e) {
    if (call === last) loadError.value = e;
  }
}
watch([() => props.parent.id, () => props.version], load, { immediate: true });

function openDialog(wish: boolean) {
  wishing.value = wish;
  dialogVisible.value = true;
}

/** Souhaités ailleurs, les manquants le restent ici : seul un ajout à cette collection la fait relire. */
function onAdded() {
  if (!wishing.value) emit("added");
}
</script>
