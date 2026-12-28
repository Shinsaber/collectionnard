<template>
  <!-- Un groupe : son parent, ce que la collection en contient, et ses lots une fois ouvert (version 1.0, lot 6) :
       une ligne de la carte des groupes, dépliée sur place comme les relations d'une fiche. -->
  <li ref="root" class="border-b border-line last:border-b-0" data-test="group">
    <!-- Déplié, l'en-tête reste en haut de l'écran tant que ses lots défilent ; le groupe suivant le pousse. -->
    <h2
      :class="{
        'sticky top-(--sticky-top) z-10 border-b border-line bg-surface': open,
      }"
      :data-sticky-group="open || undefined"
    >
      <button
        type="button"
        class="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left -outline-offset-2 hover:bg-bar"
        :aria-expanded="open"
        :aria-controls="open ? bodyId : undefined"
        data-test="group-toggle"
        @click="onToggle"
      >
        <ItemCover
          v-if="parent"
          :item="parent as Item"
          :label="label"
          :width="36"
          class="self-center!"
        />
        <span class="flex min-w-0 flex-1 flex-col gap-1.5">
          <span class="flex flex-wrap items-baseline gap-x-3">
            <span class="min-w-0 font-semibold break-words">{{ label }}</span>
            <span
              class="shrink-0 font-mono text-xs text-muted sm:ml-auto"
              data-test="group-count"
              >{{ count }}</span
            >
          </span>
          <!-- Le compte est écrit au-dessus : la barre n'est qu'un dessin. -->
          <ElProgress
            v-if="group"
            :percentage="percent(group.owned, group.total)"
            :show-text="false"
            :stroke-width="6"
            :color="complete ? 'var(--c-accent)' : 'var(--c-primary)'"
            aria-hidden="true"
          />
        </span>
        <i
          class="pi shrink-0 text-muted"
          :class="open ? 'pi-chevron-up' : 'pi-chevron-down'"
          aria-hidden="true"
        ></i>
      </button>
    </h2>

    <div
      v-if="open"
      :id="bodyId"
      class="mt-2 mr-3.5 mb-3.5 ml-5 flex flex-col gap-2 border-l-2 border-dash pl-3 sm:ml-8 sm:pl-4"
      data-test="group-body"
    >
      <LoadError v-if="loadError" :error="loadError" @retry="load" />
      <template v-else>
        <RouterLink
          v-if="parent && linkItems"
          :to="`/items/${parent.id}`"
          :aria-label="
            t('common.labelled', { label: t('groups.open'), value: label })
          "
          class="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-link pointer-coarse:min-h-11"
        >
          {{ t("groups.open") }}
          <i class="pi pi-arrow-right text-xs" aria-hidden="true"></i>
        </RouterLink>
        <CollectionItemList
          v-bind="$attrs"
          nested
          :items="lotPages.data.value"
          :schema="schema"
          :loading="lotPages.loading.value"
          :link-items="linkItems"
        />
        <ElPagination
          class="justify-center md:justify-end"
          hide-on-single-page
          layout="prev, pager, next"
          :pager-count="5"
          :total="lotPages.total.value"
          :page-size="lotPages.perPage.value"
          :current-page="lotPages.page.value"
          @current-change="onPage"
        />
        <GroupMissing
          v-if="parent && collection && !complete"
          :parent="parent"
          :collection="collection"
          :version="version"
          @added="emit('added')"
        />
      </template>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { usePagination } from "@/composables/usePagination";
import { itemLabel, type Schema } from "@/lib/schema";
import { percent } from "@/lib/stats";
import LoadError from "@/components/common/LoadError.vue";
import ItemCover from "@/components/item/ItemCover.vue";
import CollectionItemList from "./CollectionItemList.vue";
import GroupMissing from "./GroupMissing.vue";
import type {
  Collection,
  CollectionGroup,
  CollectionItem,
  Item,
  ItemType,
  PaginatedResponse,
  StatsItem,
} from "@/api/types";

defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{
    /** Le parent et son groupe ; absents pour les lots sans parent. */
    parent?: StatsItem & { item_type: ItemType };
    group?: CollectionGroup;
    /** Nombre de lots sans parent. */
    lots?: number;
    /** Paramètres de la liste des lots du groupe. */
    params: Record<string, string>;
    loadLots: (
      params: Record<string, unknown>,
    ) => Promise<PaginatedResponse<CollectionItem>>;
    version: number;
    open: boolean;
    schema?: Schema;
    linkItems?: boolean;
    collection?: Collection;
  }>(),
  {
    parent: undefined,
    group: undefined,
    lots: 0,
    schema: undefined,
    linkItems: true,
    collection: undefined,
  },
);
const emit = defineEmits<{ toggle: []; added: [] }>();

const { t } = useI18n();
const { lang } = useLang();
const bodyId = useId();
const loadError = ref<unknown>(null);

const label = computed(() =>
  props.parent ? itemLabel(props.parent, lang.value) : t("groups.without"),
);
const complete = computed(
  () => !!props.group && props.group.owned >= props.group.total,
);
/** « 30 sur 42 », « Complet · 12 sur 12 », ou le nombre de lots sans parent. */
const count = computed(() => {
  const g = props.group;
  if (!g) return t("groups.lots", props.lots);
  const n = t("stats.completeness.count", { owned: g.owned, total: g.total });
  return complete.value ? `${t("stats.completeness.complete")} · ${n}` : n;
});

/** Replié depuis son en-tête collé, le groupe revient à l'écran : la page resterait sinon bien plus bas. */
const root = ref<HTMLElement | null>(null);
async function onToggle(e: MouseEvent) {
  const button = e.currentTarget as HTMLElement;
  const stuck =
    props.open &&
    !!root.value &&
    root.value.getBoundingClientRect().top <
      button.getBoundingClientRect().top - 1;
  emit("toggle");
  if (!stuck) return;
  await nextTick();
  root.value?.scrollIntoView({ block: "start", behavior: "instant" });
}

const lotPages = usePagination((params: Record<string, unknown>) =>
  props.loadLots({ ...params, ...props.params }),
);
async function load() {
  loadError.value = null;
  try {
    await lotPages.load();
    // Dernière page vidée par un retrait : la précédente.
    if (!lotPages.data.value.length && lotPages.page.value > 1) {
      lotPages.goToPage(Math.max(1, lotPages.totalPages.value));
      await lotPages.load();
    }
  } catch (e) {
    loadError.value = e;
  }
}
function onPage(p: number) {
  lotPages.goToPage(p);
  void load();
}
watch(
  () => JSON.stringify(props.params),
  () => lotPages.goToPage(1),
);
// Une source par valeur : un tableau rendu par une seule fonction serait neuf à chaque rendu du parent, et relu.
watch(
  [() => props.open, () => props.version, () => JSON.stringify(props.params)],
  () => props.open && load(),
  { immediate: true },
);
</script>
