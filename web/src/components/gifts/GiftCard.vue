<template>
  <!-- Un cadeau que je compte offrir (P7-4) : pour qui, combien, jusqu'à quand ; remis (P7-4b), reçu, ou retiré. -->
  <li
    class="flex flex-col gap-2 rounded-xl bg-soft px-3 py-2.5 sm:flex-row sm:items-center"
    data-test="gift"
  >
    <ItemLine :item="gift.item" :to="`/items/${gift.item_id}`">
      <span class="text-sm">
        <TextLink v-if="gift.owner" :to="`/u/${gift.owner.username}`">{{
          t("gifts.for", { name: personName(gift.owner) })
        }}</TextLink>
        <span v-if="gift.quantity > 1" class="font-mono text-xs text-muted">
          · ×{{ gift.quantity }}</span
        >
        <span v-if="reserved" class="font-mono text-[11px] text-muted">
          ·
          {{ t("gifts.untilOn", { date: formatDay(gift.expires_at, lang) }) }}
        </span>
      </span>
      <span
        v-if="reserved && gift.left_list"
        class="self-start rounded-full bg-danger/10 px-2 py-0.5 font-mono text-[11px] text-danger"
        :title="t('gifts.leftHelp')"
        data-test="gift-left"
        >{{ t("gifts.leftList") }}</span
      >
      <span
        v-else-if="gift.expired"
        class="self-start rounded-full bg-danger/10 px-2 py-0.5 font-mono text-[11px] text-danger"
        :title="
          t('gifts.expiredHelp', { date: formatDay(gift.expires_at, lang) })
        "
        data-test="gift-expired"
        >{{ t("gifts.expired") }}</span
      >
      <span
        v-else-if="gift.status === 'given'"
        class="self-start rounded-full bg-tint px-2 py-0.5 font-mono text-[11px] text-tint-ink"
        data-test="gift-given"
        >{{ t("gifts.given") }}</span
      >
      <span
        v-else-if="gift.status === 'received' && gift.received_at"
        class="self-start rounded-full bg-tint px-2 py-0.5 font-mono text-[11px] text-tint-ink"
        data-test="gift-received"
        >{{
          t("gifts.received.on", {
            date: new Date(gift.received_at).toLocaleDateString(lang),
          })
        }}</span
      >
      <p v-if="gift.note" class="text-xs text-muted">{{ gift.note }}</p>
    </ItemLine>
    <div class="flex flex-wrap items-center gap-2 sm:justify-end">
      <template v-if="reserved">
        <DateField
          v-if="!gift.left_list"
          :model-value="gift.expires_at"
          :min="today()"
          :max="maxExpiry()"
          :label="t('gifts.until')"
          required
          data-test="gift-until"
          @commit="extend"
        />
        <ElButton
          size="small"
          type="primary"
          data-test="gift-hand-over"
          @click="handOver"
          >{{ t("gifts.handOver") }}</ElButton
        >
      </template>
      <!-- Un cadeau reçu se garde, chez l'offrant comme chez le destinataire (P7-4c). -->
      <ElButton
        v-if="gift.status !== 'received'"
        text
        size="small"
        :aria-label="reserved ? t('gifts.cancel') : t('gifts.remove')"
        data-test="gift-cancel"
        @click="remove"
      >
        <i class="pi pi-trash" aria-hidden="true"></i>
      </ElButton>
    </div>
  </li>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import TextLink from "@/components/common/TextLink.vue";
import { giftApi } from "@/api/client";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { maxExpiry, personName } from "@/lib/gifts";
import { formatDay, today } from "@/lib/loans";
import DateField from "@/components/common/DateField.vue";
import ItemLine from "@/components/item/ItemLine.vue";
import type { GiftReservation } from "@/api/types";

const props = defineProps<{ gift: GiftReservation }>();
const emit = defineEmits<{ changed: [] }>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();

/** Encore secrète : se prolonge, se remet ; une fois remise, elle ne se modifie plus. */
const reserved = computed(() => props.gift.status === "reserved");

async function run(action: () => Promise<unknown>, done: string) {
  try {
    await action();
    notifySuccess(t(done));
    emit("changed");
  } catch (e) {
    notifyError(e);
  }
}

/** Nouvelle échéance (PUT), le reste de la réservation gardé. */
const extend = (day: string) =>
  run(
    () =>
      giftApi.update(props.gift.id, {
        quantity: props.gift.quantity,
        expires_at: day,
        note: props.gift.note ?? "",
      }),
    "gifts.extended",
  );

/** « Je l'ai remis » : la surprise est levée, le propriétaire est prévenu. */
async function handOver() {
  const ok = await confirm({
    message: t("gifts.handOverConfirm"),
    confirmText: t("gifts.handOver"),
  });
  if (ok) await run(() => giftApi.handOver(props.gift.id), "gifts.handedOver");
}

/** Annuler une réservation encore secrète, ou retirer un cadeau remis ou reçu. */
async function remove() {
  const ok = await confirm({
    message: reserved.value
      ? t("gifts.cancelConfirm")
      : t("gifts.removeConfirm"),
    confirmText: reserved.value ? t("gifts.cancel") : t("gifts.remove"),
    danger: true,
  });
  if (ok)
    await run(
      () => giftApi.cancel(props.gift.id),
      reserved.value ? "gifts.cancelled" : "gifts.removed",
    );
}
</script>
