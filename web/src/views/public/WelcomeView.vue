<template>
  <article class="mx-auto flex w-full max-w-3xl flex-col gap-6">
    <!-- Accueil des visiteurs (Phase 8, lot 6) : ce qu'est l'instance, qu'on la rejoint sur invitation (décision 3),
         ce qu'elle ne fait pas de vos données. Les textes légaux et le signalement sont au pied de la page. -->
    <header class="flex flex-col items-start gap-3">
      <AppLogo :size="44" wordmark />
      <h1 class="text-3xl font-extrabold tracking-tight">
        {{ t("welcome.title") }}
      </h1>
      <p class="text-lg text-muted">{{ t("welcome.intro") }}</p>
    </header>

    <section class="grid gap-3 sm:grid-cols-2" data-test="welcome-features">
      <h2 class="sr-only">{{ t("welcome.featuresTitle") }}</h2>
      <div
        v-for="f in FEATURES"
        :key="f"
        class="flex flex-col gap-1 rounded-2xl bg-surface p-4 shadow-card"
      >
        <h3 class="font-bold">{{ t(`welcome.features.${f}.title`) }}</h3>
        <p class="text-sm text-muted">{{ t(`welcome.features.${f}.text`) }}</p>
      </div>
    </section>

    <section
      class="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card"
      data-test="welcome-join"
    >
      <h2 class="text-lg font-bold">{{ t("welcome.join.title") }}</h2>
      <p>{{ t("welcome.join.text") }}</p>
      <div class="flex flex-wrap gap-3">
        <RouterLink
          to="/login"
          class="el-button el-button--primary el-button--large"
          data-test="welcome-login"
          >{{ t("welcome.join.login") }}</RouterLink
        >
      </div>
    </section>

    <p class="text-sm text-muted" data-test="welcome-privacy">
      {{ t("welcome.privacy") }}
      <RouterLink
        to="/legal/privacy"
        class="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11"
        >{{ t("welcome.privacyLink") }}</RouterLink
      >
    </p>
  </article>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppLogo from "@/components/layout/AppLogo.vue";

const FEATURES = ["catalogue", "copies", "friends", "reviews"] as const;

const { t } = useI18n();
</script>
