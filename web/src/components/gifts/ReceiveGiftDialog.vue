<template>
  <!-- « Bien reçu » (P7-4b) : les exemplaires offerts quittent la liste, vers une autre de mes collections qui
       accepte l'item (attributs du nouveau lot), ou simplement retirés si je l'ai déjà ajouté à la main. -->
  <ElDialog
    v-model="visible"
    :title="t('gifts.owner.receiveTitle', { label })"
    width="36rem"
    :before-close="guard.beforeClose"
    @open="open"
  >
    <div v-if="gift" class="flex flex-col gap-4">
      <p class="text-sm text-muted">
        {{ t("gifts.owner.receiveHelp", { n: gift.quantity }, gift.quantity) }}
      </p>
      <AppSpinner v-if="loading" />
      <LoadError v-else-if="error" inset :error="error" @retry="open" />
      <ElRadioGroup
        v-else
        v-model="target"
        class="flex! flex-col! items-start! gap-2"
        data-test="receive-target"
      >
        <ElRadio
          v-for="c in targets"
          :key="c.id"
          :value="c.id"
          :data-test="`receive-into-${c.id}`"
          >{{ t("common.colon", { label: t("gifts.owner.moveTo") }) }}
          <strong>{{ c.name }}</strong>
          <span class="font-mono text-[11px] uppercase text-muted">
            · {{ typeTitle(c.collection_type, lang) }}</span
          ></ElRadio
        >
        <p v-if="targets.length === 0" class="text-xs text-muted">
          {{ t("gifts.owner.noTarget") }}
        </p>
        <ElRadio :value="REMOVE_ONLY" data-test="receive-remove-only">{{
          t("gifts.owner.removeOnly")
        }}</ElRadio>
      </ElRadioGroup>
      <div v-if="targetSchema">
        <h3 class="mb-2 text-sm font-medium">
          {{ t("gifts.owner.attributes") }}
        </h3>
        <DynamicForm
          :key="targetType?.id"
          ref="formRef"
          v-model="attributes"
          :schema="targetSchema"
        />
      </div>
    </div>
    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        type="primary"
        :loading="saving"
        :disabled="loading || !!error"
        data-test="receive-submit"
        @click="submit"
        >{{ t("gifts.owner.submit") }}</ElButton
      >
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { collectionApi, giftApi } from "@/api/client";
import { fetchAll } from "@/lib/fetchAll";
import { useLang } from "@/composables/useLang";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useDirty } from "@/composables/useDirty";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import { acceptedTypeIds } from "@/lib/collections";
import { isLendable, typeTitle, type Schema } from "@/lib/schema";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import DynamicForm from "@/components/common/DynamicForm.vue";
import type { Collection, GiftReservation } from "@/api/types";

/** Choix « le retirer seulement » (aucune collection de destination). */
const REMOVE_ONLY = "";

const props = defineProps<{
  /** La liste de souhaits. */
  collectionId: string;
  /** Type d'item du cadeau : seules les collections qui l'acceptent sont proposées. */
  itemTypeId?: string;
  gift: GiftReservation | null;
  label: string;
}>();
const emit = defineEmits<{ done: [] }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();

const collections = ref<Collection[]>([]);
const target = ref<string>(REMOVE_ONLY);
const attributes = ref<Record<string, unknown>>({});

// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const { dirty, markClean } = useDirty(() => [target.value, attributes.value]);
const guard = useCloseGuard(
  () => dirty.value,
  () => (visible.value = false),
);
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);
const saving = ref(false);

/** Mes autres collections qui acceptent l'item ; celles qui se prêtent (une possession) d'abord. */
const targets = computed(() => {
  const typeId = props.itemTypeId;
  return collections.value
    .filter((c) => c.id !== props.collectionId)
    .filter((c) => {
      const accepted = acceptedTypeIds(c);
      return !typeId || accepted.length === 0 || accepted.includes(typeId);
    })
    .sort(
      (a, b) =>
        Number(isLendable(b.collection_type?.attributes_schema)) -
        Number(isLendable(a.collection_type?.attributes_schema)),
    );
});
const targetType = computed(
  () => collections.value.find((c) => c.id === target.value)?.collection_type,
);
const targetSchema = computed(
  () => targetType.value?.attributes_schema as Schema | undefined,
);
// Les détails saisis suivent d'une collection à l'autre du même type ; un autre type les refuserait (audit Q-041).
watch(
  () => targetType.value?.id,
  () => (attributes.value = {}),
);

// Sans mes collections, rien ne se valide : seul « le retirer » resterait proposé (audit U-027).
const { loading, error, load } = useLoad(async () => {
  collections.value = [];
  target.value = REMOVE_ONLY;
  const mine = await fetchAll(collectionApi.list);
  return () => {
    collections.value = mine;
    target.value = targets.value[0]?.id ?? REMOVE_ONLY;
  };
});

async function open() {
  attributes.value = {};
  await load();
  markClean();
}

async function submit() {
  if (!props.gift) return;
  if (formRef.value && !formRef.value.validate()) return;
  saving.value = true;
  try {
    await giftApi.receive(
      props.collectionId,
      props.gift.id,
      target.value === REMOVE_ONLY
        ? {}
        : { collection_id: target.value, attributes: attributes.value },
    );
    notifySuccess(t("gifts.owner.received"));
    visible.value = false;
    emit("done");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
