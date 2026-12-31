<template>
  <AuthShell :subtitle="t('account.register.subtitle')">
    <AppSpinner v-if="checking" />
    <LoadError v-else-if="checkError" :error="checkError" @retry="check" />
    <ElAlert
      v-else-if="!valid"
      type="error"
      :closable="false"
      show-icon
      :title="t('account.register.invalid')"
      data-test="invalid-invitation"
    />
    <form
      v-else
      class="flex flex-col gap-4"
      data-test="register-form"
      @submit.prevent="submit"
    >
      <div class="flex flex-col gap-1.5">
        <label for="reg-username" :class="labelClass">{{
          t("auth.username")
        }}</label>
        <ElInput
          id="reg-username"
          v-model="username"
          size="large"
          autocomplete="username"
          autofocus
        />
        <small class="text-xs text-muted">{{
          t("account.register.usernameHelp")
        }}</small>
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="reg-email" :class="labelClass">{{
          t("account.email")
        }}</label>
        <ElInput
          id="reg-email"
          v-model="email"
          size="large"
          type="email"
          autocomplete="email"
        />
      </div>
      <PasswordFields v-model="password" />
      <ElCheckbox v-if="terms" v-model="accepted" data-test="accept-terms">
        {{ acceptParts[0]
        }}<TextLink :to="legalPath('terms')" target="_blank" underline inline>{{
          t("legal.register.link")
        }}</TextLink
        >{{ acceptParts[1] }}
      </ElCheckbox>
      <!-- Audit C-029 : la copie hors ligne se demande ; la case n'est jamais cochée d'avance. -->
      <div class="flex flex-col">
        <ElCheckbox
          v-model="offlineCopy"
          aria-describedby="reg-offline-help"
          data-test="offline-copy"
          >{{ t("offline.copyEnabled") }}</ElCheckbox
        >
        <small id="reg-offline-help" class="pl-6 text-xs text-muted">{{
          t("account.register.offlineCopyHelp")
        }}</small>
      </div>
      <ElAlert
        v-if="error"
        type="error"
        :closable="false"
        show-icon
        :title="error"
      />
      <ElButton
        type="primary"
        size="large"
        native-type="submit"
        class="mt-1"
        :loading="loading"
        :disabled="!password || (!!terms && !accepted)"
      >
        {{ t("account.register.submit") }}
      </ElButton>
    </form>
  </AuthShell>
</template>

<script setup lang="ts">
import TextLink from "@/components/common/TextLink.vue";
// Création d'un compte depuis un lien d'invitation (/register?token=…), puis connexion (P4-0).
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { isAxiosError } from "axios";
import { authApi, extractApiError, legalApi } from "@/api/client";
import type { LegalDocument } from "@/api/types";
import { legalPath } from "@/lib/legal";
import { useAuthStore } from "@/stores/auth";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import AuthShell from "@/components/layout/AuthShell.vue";
import PasswordFields from "@/components/account/PasswordFields.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

const token = String(route.query.token ?? "");
const checking = ref(true);
/** Échec de la vérification de l'invitation (réseau, serveur), distinct d'une invitation invalide (audit U-027). */
const checkError = ref<unknown>(null);
const valid = ref(false);
const username = ref("");
const email = ref("");
/** Mot de passe confirmé (PasswordFields ne l'émet que s'il est valide). */
const password = ref("");
const loading = ref(false);
const error = ref("");
/** Conditions d'utilisation à accepter (Phase 8) ; `null` sur une instance qui n'en a pas publié. */
const terms = ref<LegalDocument | null>(null);
const accepted = ref(false);
/** Copie hors ligne des collections, demandée ou non (audit C-029). */
const offlineCopy = ref(false);
/** Phrase de la case, coupée autour du lien vers les conditions. */
const acceptParts = computed(() =>
  t("legal.register.accept", { link: "\u0000" }).split("\u0000"),
);

async function loadTerms(): Promise<LegalDocument | null> {
  try {
    return await legalApi.get("terms");
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 404) return null;
    throw e;
  }
}

async function check() {
  checking.value = true;
  checkError.value = null;
  try {
    valid.value = !!token && (await authApi.checkInvitation(token)).valid;
    if (valid.value) terms.value = await loadTerms();
  } catch (e) {
    checkError.value = e;
  } finally {
    checking.value = false;
  }
}
onMounted(check);

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    await auth.register({
      token,
      username: username.value.trim(),
      email: email.value.trim(),
      password: password.value,
      terms_version: terms.value?.version,
      offline_copy: offlineCopy.value,
    });
    router.push("/");
  } catch (e) {
    error.value = extractApiError(e).message;
  } finally {
    loading.value = false;
  }
}
</script>
