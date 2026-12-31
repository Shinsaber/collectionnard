<template>
  <!-- Un cadeau qu'on m'a offert (P7-4c) : remis à confirmer (« Bien reçu » / « Pas reçu »), ou reçu. -->
  <li
    class="flex flex-col gap-2 rounded-xl bg-soft px-3 py-2.5 sm:flex-row sm:items-center"
    data-test="received-gift"
  >
    <ItemLine :item="gift.item" :to="`/items/${gift.item_id}`">
      <span class="text-sm">
        {{ t("gifts.received.by", { name: personName(gift.giver) }) }}
        <span v-if="gift.quantity > 1" class="font-mono text-xs text-muted">
          · ×{{ gift.quantity }}</span
        >
      </span>
      <span class="font-mono text-[11px] text-muted">{{ when }}</span>
    </ItemLine>
    <div
      v-if="gift.status === 'given' && gift.collection_id"
      class="flex flex-wrap items-center gap-2 sm:justify-end"
    >
      <ElButton
        size="small"
        type="primary"
        data-test="gift-receive"
        @click="emit('receive', gift)"
        >{{ t("gifts.owner.receive") }}</ElButton
      >
      <ElButton
        size="small"
        text
        data-test="gift-decline"
        @click="emit('decline', gift)"
        >{{ t("gifts.owner.decline") }}</ElButton
      >
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { personName } from "@/lib/gifts";
import ItemLine from "@/components/item/ItemLine.vue";
import type { GiftReservation } from "@/api/types";

const props = defineProps<{ gift: GiftReservation }>();
const emit = defineEmits<{
  receive: [gift: GiftReservation];
  decline: [gift: GiftReservation];
}>();
const { t } = useI18n();
const { lang } = useLang();

const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(lang.value) : "";
/** « Remis le …, à confirmer » ou « Reçu le … ». */
const when = computed(() =>
  props.gift.status === "given"
    ? t("gifts.received.pending", { date: day(props.gift.given_at) })
    : t("gifts.received.on", { date: day(props.gift.received_at) }),
);
</script>
