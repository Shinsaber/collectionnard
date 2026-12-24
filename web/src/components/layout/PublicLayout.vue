<template>
  <div class="flex min-h-dvh flex-col bg-canvas text-ink">
    <!-- Sous `sm`, logo sans son nom : l'en-tête tient dans un téléphone (audit U-012). -->
    <header
      class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-bar px-4 py-3 shadow-bar sm:px-6"
    >
      <RouterLink
        to="/"
        :aria-label="`Collectionnard, ${t('sharing.public.mySpace')}`"
        class="flex items-center pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        data-test="public-logo"
      >
        <AppLogo :size="28" :wordmark="wide" />
      </RouterLink>
      <div class="flex items-center gap-2 sm:gap-3">
        <LangSwitch />
        <ThemeToggle />
        <RouterLink
          :to="auth.isAuthenticated ? '/' : '/login'"
          class="el-button el-button--primary"
          data-test="public-account"
          >{{
            auth.isAuthenticated
              ? t("sharing.public.mySpace")
              : t("sharing.public.signIn")
          }}</RouterLink
        >
      </div>
    </header>
    <main
      id="contenu"
      tabindex="-1"
      class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6"
    >
      <RouterView />
    </main>
    <LegalFooter class="px-4 pb-6" />
    <AnnounceRegion />
  </div>
</template>

<script setup lang="ts">
// Coquille des pages publiques (P4-2) : profil, collection, lien de partage — sans menu
// de l'application ni administration, accessibles sans compte.
import { useI18n } from "vue-i18n";
import { useMediaQuery } from "@/composables/useMediaQuery";
import { useAuthStore } from "@/stores/auth";
import AnnounceRegion from "@/components/common/AnnounceRegion.vue";
import AppLogo from "./AppLogo.vue";
import LangSwitch from "./LangSwitch.vue";
import LegalFooter from "./LegalFooter.vue";
import ThemeToggle from "./ThemeToggle.vue";

const { t } = useI18n();
const auth = useAuthStore();
const wide = useMediaQuery("(min-width: 640px)");
</script>
