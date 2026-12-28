<template>
  <AppSpinner v-if="loading" />
  <!-- Jamais de formulaire vierge sur un type existant : l'enregistrer l'écraserait (audit U-027). -->
  <LoadError
    v-else-if="loadError"
    :error="loadError"
    :not-found-text="t('admin.shared.notFound')"
    :back="{ to: back, label: t(cfg.listTitleKey) }"
    @retry="load"
  />
  <div v-else>
    <RouterLink
      :to="back"
      class="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-link pointer-coarse:min-h-11"
    >
      <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i>
      {{ t(cfg.listTitleKey) }}
    </RouterLink>

    <PageHeader :eyebrow="eyebrow" :title="title">
      <template #actions>
        <span
          v-if="dirty"
          class="flex items-center gap-1.5 text-[13px] text-muted"
          role="status"
        >
          <span class="size-2 rounded-full bg-accent" aria-hidden="true"></span>
          {{ t("admin.shared.unsaved") }}
        </span>
        <ElButton class="max-md:hidden!" @click="router.push(back)">
          {{ t("common.cancel") }}
        </ElButton>
        <ElButton
          type="primary"
          class="max-md:hidden!"
          :loading="saving"
          :disabled="!!id && !dirty"
          @click="save"
        >
          {{ id ? t("common.save") : t("common.create") }}
        </ElButton>
      </template>
    </PageHeader>

    <SchemaBuilder
      ref="builderRef"
      v-model="form.attributes_schema"
      :features="{
        completeness: kind === 'relation',
        unlisted: kind === 'item',
        lendable: kind === 'collection',
        private: kind === 'collection',
        identifier: kind === 'item',
        thirdParty: kind === 'item',
        criteria: kind === 'review',
      }"
      @invalid="schemaInvalid = $event"
    >
      <template #aside>
        <TypeIdentityCard
          ref="identity"
          v-model:form="form"
          :kind="kind"
          :name-placeholder="t(cfg.namePlaceholderKey)"
          :name-error="nameError"
        />
      </template>
    </SchemaBuilder>

    <!-- Mobile : enregistrement en barre fixe au-dessus des onglets -->
    <div
      data-save-bar
      class="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex gap-2.5 bg-surface px-4 py-3 shadow-bar-up md:hidden"
    >
      <ElButton class="flex-1" @click="router.push(back)">
        {{ t("common.cancel") }}
      </ElButton>
      <ElButton
        type="primary"
        class="flex-[1.6]"
        :loading="saving"
        :disabled="!!id && !dirty"
        @click="save"
      >
        {{ id ? t("common.save") : t("common.create") }}
      </ElButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useLang } from "@/composables/useLang";
import { useMetaTypes } from "@/stores/metaTypes";
import { typeTitle } from "@/lib/schema";
import { extractApiError } from "@/api/client";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import SchemaBuilder from "@/components/common/SchemaBuilder.vue";
import TypeIdentityCard from "@/components/admin/TypeIdentityCard.vue";
import { TYPE_KINDS, formOf, type TypeForm, type TypeKind } from "./typeKinds";

// Page d'édition d'un méta-type (item, relation, collection) : identité et schéma des
// attributs. Remplace les anciens dialogues ; une sortie avec des changements non
// enregistrés demande confirmation.
const props = defineProps<{ kind: TypeKind; id?: string }>();

const { t } = useI18n();
const { lang } = useLang();
const router = useRouter();
const route = useRoute();
const { notifyError, notifySuccess, notifyWarning } = useNotify();
const metaTypes = useMetaTypes();

const cfg = computed(() => TYPE_KINDS[props.kind]);
/** Retour à la liste, à la page d'où l'on vient (`from`, audit U-029). */
const back = computed(() => ({
  path: cfg.value.listPath,
  query: route.query.from ? { page: route.query.from } : {},
}));
const saving = ref(false);
const form = ref<TypeForm>(formOf());
const builderRef = ref<InstanceType<typeof SchemaBuilder> | null>(null);
const identity = ref<InstanceType<typeof TypeIdentityCard> | null>(null);
/** Nom vide, ou déjà pris selon le serveur : dit sous le champ, plus dans un toast (audit U-042). */
const nameError = ref("");
watch(
  () => form.value.name,
  () => (nameError.value = ""),
);
/** Instantané de la dernière version enregistrée (détection des changements). */
const saved = ref("");
/** Type chargé et instantané pris : avant, le formulaire vide n'est pas une modification (audit Q-056). */
const ready = ref(false);
/** Champ sans clé ou en double : absent du schéma émis, il compte pourtant comme une modification (audit U-039). */
const schemaInvalid = ref(false);
const dirty = computed(
  () =>
    ready.value &&
    (schemaInvalid.value || JSON.stringify(form.value) !== saved.value),
);

const eyebrow = computed(
  () =>
    `${t(`admin.shared.kinds.${props.kind}`)}${form.value.name ? ` · ${form.value.name}` : ""}`,
);
/** Nom affiché (x-title du schéma en cours d'édition), sinon identifiant, sinon « Nouveau type ». */
const title = computed(
  () =>
    typeTitle(
      {
        name: form.value.name,
        attributes_schema: form.value.attributes_schema,
      },
      lang.value,
    ) || t("admin.shared.newType"),
);

const {
  loading,
  error: loadError,
  load: loadType,
} = useLoad(async () => {
  const type = props.id ? await cfg.value.get(props.id) : null;
  return () => {
    form.value = formOf(type);
    builderRef.value?.resetFromSchema(form.value.attributes_schema);
  };
});

async function load() {
  ready.value = false;
  if (!(await loadType())) return;
  // Le constructeur normalise le schéma à l'ouverture : l'instantané suit ce premier rendu.
  setTimeout(() => {
    saved.value = JSON.stringify(form.value);
    ready.value = true;
  });
}

/** Nom refusé : message sous le champ, focus dessus. */
function rejectName(message: string) {
  nameError.value = message;
  identity.value?.focusName();
}

async function save() {
  if (!form.value.name.trim()) {
    rejectName(t("errors.required"));
    return;
  }
  if (schemaInvalid.value) {
    builderRef.value?.revealInvalid();
    notifyWarning(t("schema.builder.fixKeys"));
    return;
  }
  saving.value = true;
  try {
    await cfg.value.save(form.value, props.id);
    notifySuccess(t(props.id ? cfg.value.updatedKey : cfg.value.createdKey));
    metaTypes.invalidate();
    saved.value = JSON.stringify(form.value);
    router.push(back.value);
  } catch (e) {
    if (extractApiError(e).code === "conflict")
      rejectName(t("admin.shared.nameTaken"));
    else notifyError(e);
  } finally {
    saving.value = false;
  }
}

useLeaveGuard(() => dirty.value && !saving.value);

onMounted(() => {
  if (props.kind === "item")
    metaTypes.loadReviewTypes().catch((e) => notifyError(e));
  if (props.kind === "review")
    metaTypes.loadRelationTypes().catch((e) => notifyError(e));
  if (props.kind !== "item")
    metaTypes
      .loadItemTypes()
      .catch((e) => notifyError(e, t("admin.relationTypes.itemTypesFailed")));
  load();
});
watch([() => props.kind, () => props.id], () => load());
</script>
