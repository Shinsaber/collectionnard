<template>
  <!-- Échec d'un chargement (audit U-027), distinct d'un état vide : un 404 dit « introuvable », toute autre erreur
       dit l'échec avec le message de l'API, et propose « Réessayer ». -->
  <div
    role="alert"
    class="flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-10 text-center shadow-card"
    data-test="load-error"
  >
    <i
      class="pi pi-exclamation-circle text-2xl text-danger"
      aria-hidden="true"
    ></i>
    <p class="font-semibold text-ink">
      {{
        notFound
          ? (notFoundText ?? t("common.loadError.notFound"))
          : t("common.loadError.failed")
      }}
    </p>
    <p v-if="!notFound && detail" class="text-sm text-muted">{{ detail }}</p>
    <div class="flex flex-wrap justify-center gap-2">
      <ElButton
        v-if="!notFound"
        type="primary"
        data-test="load-retry"
        @click="emit('retry')"
      >
        <i class="pi pi-refresh mr-2" aria-hidden="true"></i>
        {{ t("common.loadError.retry") }}
      </ElButton>
      <RouterLink v-if="back" :to="back.to" class="el-button">{{
        back.label
      }}</RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { extractApiError } from "@/api/client";

const props = defineProps<{
  /** Erreur du chargement (axios ou autre). */
  error: unknown;
  /** Texte d'un 404 propre à la page (« Collection introuvable »). */
  notFoundText?: string;
  /** Lien de retour facultatif (liste, accueil). */
  back?: { to: string; label: string };
}>();
const emit = defineEmits<{ retry: [] }>();
const { t } = useI18n();

const apiError = computed(() => extractApiError(props.error));
const notFound = computed(() => apiError.value.code === "not_found");
const detail = computed(() => apiError.value.message);
</script>
