<template>
  <div>
    <!-- Bureau / tablette : une colonne par attribut contextuel du type de collection. -->
    <div
      class="hidden overflow-hidden rounded-2xl bg-surface shadow-card md:block"
    >
      <ElTable
        v-loading="loading"
        :data="items"
        row-key="id"
        :empty-text="emptyText || t('collections.detail.empty')"
      >
        <ElTableColumn
          v-if="selection?.active"
          width="52"
          class-name="select-cell"
          label-class-name="select-cell"
        >
          <template #header>
            <input
              type="checkbox"
              class="size-5 accent-primary pointer-coarse:size-11"
              :aria-label="t('batch.selectPage')"
              :checked="pageChecked"
              data-test="select-page"
              @change="selection.togglePage(items)"
            />
          </template>
          <template #default="{ row }">
            <input
              type="checkbox"
              class="size-5 accent-primary pointer-coarse:size-11"
              :aria-label="
                t('batch.selectLot', { label: labelOf(row as CollectionItem) })
              "
              :checked="selection.has((row as CollectionItem).id)"
              data-test="select-row"
              @change="selection.toggle(row as CollectionItem)"
            />
          </template>
        </ElTableColumn>
        <ElTableColumn width="68" class-name="cover-cell">
          <template #default="{ row }">
            <ItemCover
              v-if="(row as CollectionItem).item"
              :item="(row as CollectionItem).item!"
              :label="labelOf(row as CollectionItem)"
              :width="36"
            />
          </template>
        </ElTableColumn>
        <ElTableColumn :label="t('collections.detail.item')" min-width="240">
          <template #default="{ row }">
            <div class="flex flex-col gap-0.5 py-1">
              <RouterLink
                v-if="linkItems"
                :to="`/items/${(row as CollectionItem).item_id}`"
                class="flex items-center text-[15px] font-bold text-ink hover:text-link pointer-coarse:min-h-11"
                >{{ labelOf(row as CollectionItem) }}</RouterLink
              >
              <span v-else class="text-[15px] font-bold text-ink">{{
                labelOf(row as CollectionItem)
              }}</span>
              <span class="font-mono text-xs uppercase text-muted">{{
                typeTitle((row as CollectionItem).item?.item_type, lang) || "?"
              }}</span>
              <LoanFlag :lot="row as CollectionItem" />
              <GivenGiftsBlock
                v-if="(row as CollectionItem).gifts?.length"
                :lot="row as CollectionItem"
                @receive="(g) => emit('receiveGift', row as CollectionItem, g)"
                @decline="(g) => emit('declineGift', row as CollectionItem, g)"
              />
              <ReservationBlock
                v-if="reservable"
                :lot="row as CollectionItem"
                @reserve="(ci) => emit('reserve', ci)"
              />
            </div>
          </template>
        </ElTableColumn>
        <ElTableColumn
          v-if="showQuantity"
          :label="t('collections.lots.quantityShort')"
          width="72"
          align="right"
        >
          <template #default="{ row }">
            <span class="font-mono text-sm" data-test="lot-quantity-cell"
              >×{{ (row as CollectionItem).quantity }}</span
            >
          </template>
        </ElTableColumn>
        <ElTableColumn
          v-for="key in attrKeys"
          :key="key"
          :label="fieldLabel(schema, key, lang)"
          min-width="130"
        >
          <template #default="{ row }">
            <span class="text-sm">{{
              valueOf(row as CollectionItem, key)
            }}</span>
          </template>
        </ElTableColumn>
        <!-- Galeries (photos de l'exemplaire, lot M5) : vignettes cliquables -->
        <ElTableColumn
          v-for="key in galleryKeys"
          :key="key"
          :label="fieldLabel(schema, key, lang)"
          min-width="150"
        >
          <template #default="{ row }">
            <GalleryThumbs
              :urls="urlsOf(row as CollectionItem, key)"
              :label="fieldLabel(schema, key, lang)"
            />
          </template>
        </ElTableColumn>
        <ElTableColumn
          v-if="!readonly && !selection?.active"
          width="120"
          align="right"
          fixed="right"
        >
          <template #default="{ row }">
            <div class="flex justify-end gap-2">
              <ElButton
                text
                circle
                :aria-label="t('collections.detail.editAttributes')"
                @click="emit('edit', row as CollectionItem)"
              >
                <i class="pi pi-pencil" aria-hidden="true"></i>
              </ElButton>
              <LotActionsMenu
                :lot="row as CollectionItem"
                :label="labelOf(row as CollectionItem)"
                :commands="menuCommands"
                @command="(cmd) => onCommand(cmd, row as CollectionItem)"
              />
            </div>
          </template>
        </ElTableColumn>
      </ElTable>
    </div>

    <!-- Mobile : cartes ; attributs renseignés en ligne, actions dans un menu. -->
    <label
      v-if="selection?.active && items.length"
      class="mb-2.5 flex min-h-11 items-center gap-3 px-2.5 text-sm md:hidden"
    >
      <input
        type="checkbox"
        class="size-6 accent-primary"
        :checked="pageChecked"
        @change="selection.togglePage(items)"
      />
      {{ t("batch.selectPage") }}
    </label>
    <ul v-loading="loading" class="flex flex-col gap-2.5 md:hidden">
      <li
        v-for="ci in items"
        :key="ci.id"
        class="flex gap-3 rounded-2xl bg-surface p-2.5 shadow-card"
      >
        <label
          v-if="selection?.active"
          class="flex min-w-11 items-center justify-center self-stretch"
        >
          <input
            type="checkbox"
            class="size-6 accent-primary"
            :aria-label="t('batch.selectLot', { label: labelOf(ci) })"
            :checked="selection.has(ci.id)"
            data-test="select-card"
            @change="selection.toggle(ci)"
          />
        </label>
        <ItemCover
          v-if="ci.item"
          :item="ci.item"
          :label="labelOf(ci)"
          :width="48"
        />
        <div class="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <RouterLink
            v-if="linkItems"
            :to="`/items/${ci.item_id}`"
            class="flex items-center text-[15px] font-bold leading-tight text-ink pointer-coarse:min-h-11"
            >{{ labelOf(ci) }}</RouterLink
          >
          <span v-else class="text-[15px] font-bold leading-tight text-ink">{{
            labelOf(ci)
          }}</span>
          <span
            v-if="ci.quantity > 1"
            class="self-start rounded-full bg-tint px-2 py-0.5 font-mono text-[11px] text-tint-ink"
            >{{ t("collections.lots.copies", ci.quantity) }}</span
          >
          <LoanFlag :lot="ci" />
          <GivenGiftsBlock
            v-if="ci.gifts?.length"
            :lot="ci"
            @receive="(g) => emit('receiveGift', ci, g)"
            @decline="(g) => emit('declineGift', ci, g)"
          />
          <ReservationBlock
            v-if="reservable"
            :lot="ci"
            @reserve="(lot) => emit('reserve', lot)"
          />
          <dl
            v-if="filledKeys(ci).length"
            class="flex flex-wrap gap-x-3 gap-y-1 text-[13px]"
          >
            <div v-for="key in filledKeys(ci)" :key="key" class="flex gap-1">
              <dt class="text-muted">{{ fieldLabel(schema, key, lang) }} :</dt>
              <dd class="font-medium">{{ valueOf(ci, key) }}</dd>
            </div>
          </dl>
          <GalleryThumbs
            v-for="key in galleryKeys"
            :key="key"
            :urls="urlsOf(ci, key)"
            :label="fieldLabel(schema, key, lang)"
            :size="48"
          />
        </div>
        <LotActionsMenu
          v-if="!readonly && !selection?.active"
          class="self-center"
          :lot="ci"
          :label="labelOf(ci)"
          :commands="['edit', ...menuCommands]"
          @command="(cmd) => onCommand(cmd, ci)"
        />
      </li>
      <li
        v-if="!loading && items.length === 0"
        class="rounded-2xl bg-surface p-6 text-center text-sm text-muted shadow-card"
      >
        {{ emptyText || t("collections.detail.empty") }}
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import {
  fieldLabel,
  fieldValue,
  galleryUrls,
  isImageGallery,
  itemLabel,
  orderedKeys,
  typeTitle,
  type Schema,
} from "@/lib/schema";
import ItemCover from "@/components/item/ItemCover.vue";
import GalleryThumbs from "@/components/common/GalleryThumbs.vue";
import LoanFlag from "./LoanFlag.vue";
import GivenGiftsBlock from "@/components/gifts/GivenGiftsBlock.vue";
import ReservationBlock from "@/components/gifts/ReservationBlock.vue";
import LotActionsMenu from "./LotActionsMenu.vue";
import type { LotCommand } from "@/lib/lots";
import type { LotSelection } from "@/composables/useLotSelection";
import type { CollectionItem, GiftReservation } from "@/api/types";

// Items d'une collection : colonnes / attributs tirés du schéma du CollectionType.
const props = withDefaults(
  defineProps<{
    items: CollectionItem[];
    schema: Schema | undefined;
    loading: boolean;
    /** Lecture seule (page publique, lien de partage) : ni modification ni retrait. */
    readonly?: boolean;
    /** Lien vers la fiche de l'item (réservée aux comptes connectés). */
    linkItems?: boolean;
    /** Texte de la liste vide (défaut : collection vide). */
    emptyText?: string;
    /** Le type de la collection ouvre les prêts (`x-lendable`, P7-3) : « Prêter… », « Prêts… ». */
    lendable?: boolean;
    /** Liste de souhaits d'un ami (P7-4) : réservations et « Réserver ». */
    reservable?: boolean;
    /** Sélection de plusieurs lots (version 1.0, lot 5) : une case par lot, à la place de ses actions. */
    selection?: LotSelection;
  }>(),
  {
    readonly: false,
    linkItems: true,
    emptyText: "",
    lendable: false,
    reservable: false,
    selection: undefined,
  },
);

const emit = defineEmits<{
  edit: [ci: CollectionItem];
  split: [ci: CollectionItem];
  merge: [ci: CollectionItem];
  remove: [ci: CollectionItem];
  lend: [ci: CollectionItem];
  loans: [ci: CollectionItem];
  reserve: [ci: CollectionItem];
  receiveGift: [ci: CollectionItem, gift: GiftReservation];
  declineGift: [ci: CollectionItem, gift: GiftReservation];
}>();

const { t } = useI18n();
const { lang } = useLang();

/** Tous les lots de la page sont cochés. */
const pageChecked = computed(
  () =>
    props.items.length > 0 &&
    props.items.every((ci) => props.selection?.has(ci.id)),
);

/** Attributs contextuels du type de collection, dans l'ordre du schéma (hors galeries). */
const attrKeys = computed(() =>
  orderedKeys(props.schema, {}).filter((k) => !isImageGallery(props.schema, k)),
);
/** Actions du menu d'un lot (hors « Modifier », bouton à part sur bureau). */
const menuCommands = computed<LotCommand[]>(() =>
  props.lendable
    ? ["split", "merge", "lend", "loans", "remove"]
    : ["split", "merge", "remove"],
);
/** Colonne « Qté » : seulement si un lot de la page compte plusieurs exemplaires. */
const showQuantity = computed(() => props.items.some((ci) => ci.quantity > 1));
/** Galeries du type de collection (photos de l'exemplaire), en vignettes. */
const galleryKeys = computed(() =>
  orderedKeys(props.schema, {}).filter((k) => isImageGallery(props.schema, k)),
);

function urlsOf(ci: CollectionItem, key: string): string[] {
  return galleryUrls(props.schema, ci.attributes, key);
}

function labelOf(ci: CollectionItem): string {
  return itemLabel(ci.item, lang.value);
}

function valueOf(ci: CollectionItem, key: string): string {
  if (!(key in (ci.attributes ?? {}))) return "";
  return fieldValue(props.schema, key, ci.attributes[key], lang.value);
}

function onCommand(cmd: LotCommand, ci: CollectionItem) {
  switch (cmd) {
    case "edit":
      return emit("edit", ci);
    case "split":
      return emit("split", ci);
    case "merge":
      return emit("merge", ci);
    case "lend":
      return emit("lend", ci);
    case "loans":
      return emit("loans", ci);
    default:
      return emit("remove", ci);
  }
}

function filledKeys(ci: CollectionItem): string[] {
  return attrKeys.value.filter((k) => valueOf(ci, k) !== "");
}
</script>
