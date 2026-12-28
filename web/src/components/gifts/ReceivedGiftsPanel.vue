<template>
  <!-- Onglet « Reçus » (P7-4c) : les cadeaux remis à confirmer, toutes listes confondues, puis l'historique des cadeaux
       reçus. Un cadeau reçu ne se supprime pas. -->
  <div class="flex flex-col gap-4" data-test="received-gifts">
    <AppSpinner
      v-if="
        loading && toConfirm.length === 0 && received.data.value.length === 0
      "
    />
    <LoadError v-else-if="error" :error="error" @retry="reload" />
    <template v-else>
      <section v-if="toConfirm.length" class="flex flex-col gap-2">
        <h2 class="text-lg font-extrabold tracking-tight">
          {{ t("gifts.received.toConfirm") }}
        </h2>
        <ul
          class="flex flex-col gap-2 rounded-2xl bg-surface p-3 shadow-card"
          data-test="gifts-to-confirm"
        >
          <ReceivedGiftCard
            v-for="g in toConfirm"
            :key="g.id"
            :gift="g"
            @receive="openReceive"
            @decline="onDecline"
          />
        </ul>
      </section>
      <p
        v-if="received.data.value.length === 0"
        class="rounded-2xl bg-surface p-5 text-muted shadow-card"
        data-test="received-none"
      >
        {{ t("gifts.received.none") }}
      </p>
      <ul
        v-else
        class="flex flex-col gap-2 rounded-2xl bg-surface p-3 shadow-card"
        data-test="gifts-received"
      >
        <ReceivedGiftCard
          v-for="g in received.data.value"
          :key="g.id"
          :gift="g"
        />
      </ul>
      <ElPagination
        class="justify-end"
        hide-on-single-page
        layout="prev, pager, next"
        :total="received.total.value"
        :page-size="received.perPage.value"
        :current-page="received.page.value"
        @current-change="received.goToPage"
      />
    </template>

    <ReceiveGiftDialog
      v-model:visible="receiveVisible"
      :collection-id="target?.collection_id ?? ''"
      :item-type-id="target?.item?.item_type_id"
      :gift="target"
      :label="target?.item ? itemLabel(target.item, lang) : ''"
      @done="reload"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { giftApi } from "@/api/client";
import { fetchAll } from "@/lib/fetchAll";
import { useGiftDecline } from "@/composables/useGiftDecline";
import { useLang } from "@/composables/useLang";
import { useLoad } from "@/composables/useLoad";
import { usePagination } from "@/composables/usePagination";
import { useQueryState } from "@/composables/useQueryState";
import { itemLabel } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import ReceiveGiftDialog from "./ReceiveGiftDialog.vue";
import ReceivedGiftCard from "./ReceivedGiftCard.vue";
import type { GiftReservation } from "@/api/types";

const { t } = useI18n();
const { lang } = useLang();
const { decline } = useGiftDecline();

/** Remises à confirmer : peu nombreuses, chargées d'un coup. */
const toConfirm = ref<GiftReservation[]>([]);
// Clé à part : les autres onglets de la page se partagent `page`.
const page = useQueryState("rpage", 1);
const received = usePagination(
  (params: Record<string, unknown>) =>
    giftApi.received({ ...params, status: "received" }),
  { page },
);

const {
  loading,
  error,
  load: reload,
} = useLoad(async () => {
  const [pending] = await Promise.all([
    fetchAll((page) => giftApi.received({ status: "given", ...page })),
    received.load(),
  ]);
  return () => (toConfirm.value = pending);
});

const receiveVisible = ref(false);
const target = ref<GiftReservation | null>(null);
function openReceive(g: GiftReservation) {
  target.value = g;
  receiveVisible.value = true;
}

async function onDecline(g: GiftReservation) {
  if (g.collection_id && (await decline(g.collection_id, g))) await reload();
}

watch(page, reload);
onMounted(reload);
</script>
