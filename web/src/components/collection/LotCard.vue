<template>
  <!-- Un lot en carte (mobile), ou en ligne dans la carte d'un groupe (`nested`, version 1.0, lot 6). -->
  <li
    class="flex gap-3"
    :class="
      nested
        ? 'border-b border-line py-2.5 last:border-b-0'
        : 'rounded-2xl bg-surface p-2.5 shadow-card'
    "
    data-test="lot-card"
  >
    <label
      v-if="selection?.active"
      class="flex min-w-11 items-center justify-center self-stretch"
    >
      <input
        type="checkbox"
        class="size-6 accent-primary"
        :aria-label="t('batch.selectLot', { label: label })"
        :checked="selection.has(lot.id)"
        data-test="select-card"
        @change="selection.toggle(lot)"
      />
    </label>
    <ItemCover
      v-if="lot.item"
      :item="lot.item"
      :label="label"
      :width="nested ? 36 : 48"
    />
    <div class="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
      <RouterLink
        v-if="linkItems"
        :to="`/items/${lot.item_id}`"
        class="flex items-center text-[15px] font-bold leading-tight text-ink pointer-coarse:min-h-11"
        >{{ label }}</RouterLink
      >
      <span v-else class="text-[15px] font-bold leading-tight text-ink">{{
        label
      }}</span>
      <span v-if="nested" class="font-mono text-xs uppercase text-muted">{{
        typeTitle(lot.item?.item_type, lang) || "?"
      }}</span>
      <span
        v-if="lot.quantity > 1"
        class="self-start rounded-full bg-tint px-2 py-0.5 font-mono text-[11px] text-tint-ink"
        >{{ t("collections.lots.copies", lot.quantity) }}</span
      >
      <LoanFlag :lot="lot" />
      <GivenGiftsBlock
        v-if="lot.gifts?.length"
        :lot="lot"
        @receive="(g) => emit('receiveGift', g)"
        @decline="(g) => emit('declineGift', g)"
      />
      <ReservationBlock
        v-if="reservable"
        :lot="lot"
        @reserve="emit('reserve')"
      />
      <dl
        v-if="filledKeys.length"
        class="flex flex-wrap gap-x-3 gap-y-1 text-[13px]"
      >
        <div
          v-for="key in filledKeys"
          :key="key"
          :class="nested ? 'rounded-xl bg-soft px-2 py-0.5 *:inline' : 'flex'"
        >
          <dt class="mr-1 text-muted">
            {{ t("common.colon", { label: fieldLabel(schema, key, lang) }) }}
          </dt>
          <dd class="font-medium">{{ valueOf(key) }}</dd>
        </div>
      </dl>
      <GalleryThumbs
        v-for="key in galleryKeys"
        :key="key"
        :urls="galleryUrls(schema, lot.attributes, key)"
        :label="fieldLabel(schema, key, lang)"
        :size="48"
      />
    </div>
    <button
      v-if="nested && !readonly && !selection?.active"
      type="button"
      class="row-action hidden! self-center md:flex!"
      :aria-label="
        t('common.labelled', {
          label: t('collections.detail.editAttributes'),
          value: label,
        })
      "
      data-test="lot-edit"
      @click="emit('command', 'edit')"
    >
      <i class="pi pi-pencil" aria-hidden="true"></i>
    </button>
    <LotActionsMenu
      v-if="!readonly && !selection?.active"
      class="self-center"
      :lot="lot"
      :label="label"
      :commands="['edit', ...commands]"
      @command="(cmd) => emit('command', cmd)"
    />
  </li>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import type { LotSelection } from "@/composables/useLotSelection";
import type { LotCommand } from "@/lib/lots";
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
import GalleryThumbs from "@/components/common/GalleryThumbs.vue";
import GivenGiftsBlock from "@/components/gifts/GivenGiftsBlock.vue";
import ReservationBlock from "@/components/gifts/ReservationBlock.vue";
import ItemCover from "@/components/item/ItemCover.vue";
import LoanFlag from "./LoanFlag.vue";
import LotActionsMenu from "./LotActionsMenu.vue";
import type { CollectionItem, GiftReservation } from "@/api/types";

const props = defineProps<{
  lot: CollectionItem;
  schema: Schema | undefined;
  /** Actions du menu, hors « Modifier ». */
  commands: LotCommand[];
  linkItems?: boolean;
  nested?: boolean;
  readonly?: boolean;
  reservable?: boolean;
  selection?: LotSelection;
}>();
const emit = defineEmits<{
  command: [cmd: LotCommand];
  reserve: [];
  receiveGift: [gift: GiftReservation];
  declineGift: [gift: GiftReservation];
}>();

const { t } = useI18n();
const { lang } = useLang();

const label = computed(() => itemLabel(props.lot.item, lang.value));
const keys = computed(() => orderedKeys(props.schema, {}));
const galleryKeys = computed(() =>
  keys.value.filter((k) => isImageGallery(props.schema, k)),
);
/** Attributs renseignés, galeries à part. */
const filledKeys = computed(() =>
  keys.value.filter(
    (k) => !isImageGallery(props.schema, k) && valueOf(k) !== "",
  ),
);

function valueOf(key: string): string {
  const attrs = props.lot.attributes ?? {};
  return key in attrs
    ? fieldValue(props.schema, key, attrs[key], lang.value)
    : "";
}
</script>
