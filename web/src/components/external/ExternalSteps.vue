<template>
  <div>
    <!-- Titre de l'étape (audits U-061 et U-063) : il reçoit le focus à chaque changement d'étape. Seul sur mobile, où
         les étapes horizontales ne tiennent pas ; ailleurs, elles le montrent déjà. -->
    <h2
      ref="title"
      tabindex="-1"
      class="mb-5 font-mono text-xs uppercase tracking-wider text-muted md:sr-only"
      data-test="step-title"
    >
      {{
        t("admin.external.stepOf", {
          n: step + 1,
          total: EXTERNAL_STEPS.length,
          title: t(`admin.external.steps.${EXTERNAL_STEPS[step]}`),
        })
      }}
    </h2>
    <!-- Import appliqué : une étape de plus, pour que la dernière passe elle aussi au vert. -->
    <ElSteps
      v-if="!isMobile"
      :active="
        step === EXTERNAL_STEPS.length - 1 ? EXTERNAL_STEPS.length : step
      "
      finish-status="success"
      class="mb-6"
      data-test="steps"
    >
      <ElStep
        v-for="name in EXTERNAL_STEPS"
        :key="name"
        :title="t(`admin.external.steps.${name}`)"
      />
    </ElSteps>
  </div>
</template>

<script setup lang="ts">
// Étapes de l'import externe : où l'on en est.
import { nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { MOBILE_QUERY, useMediaQuery } from "@/composables/useMediaQuery";
import { EXTERNAL_STEPS } from "@/lib/externalPlan";

const props = defineProps<{ step: number }>();
const { t } = useI18n();
const isMobile = useMediaQuery(MOBILE_QUERY);
const title = ref<HTMLElement | null>(null);

/** Aussi appelé quand une étape se refait sur place : ce qui avait le focus a pu disparaître. */
const focus = () => void nextTick(() => title.value?.focus());
watch(() => props.step, focus);
defineExpose({ focus });
</script>
