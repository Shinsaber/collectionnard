<template>
  <section class="flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-card">
    <h2 class="text-lg font-extrabold tracking-tight">
      {{ t("account.password.title") }}
    </h2>
    <form
      :key="passwordKey"
      class="flex max-w-sm flex-col gap-4"
      @submit.prevent="savePassword"
    >
      <div class="flex flex-col gap-1.5">
        <label :for="`${id}-current`" :class="labelClass">{{
          t("account.password.current")
        }}</label>
        <ElInput
          :id="`${id}-current`"
          v-model="current"
          size="large"
          type="password"
          show-password
          autocomplete="current-password"
        />
      </div>
      <PasswordFields v-model="next" />
      <ElButton
        type="primary"
        native-type="submit"
        class="self-start"
        :loading="savingPassword"
        :disabled="!current || !next"
        >{{ t("account.password.submit") }}</ElButton
      >
    </form>
  </section>
</template>

<script setup lang="ts">
// Changement de mot de passe : les autres sessions du compte se ferment. Pas de garde de sortie : le navigateur
// remplit souvent seul le mot de passe actuel, la question se poserait sans qu'on ait rien saisi.
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "@/stores/auth";
import { useNotify } from "@/composables/useNotify";
import PasswordFields from "@/components/account/PasswordFields.vue";

const { t } = useI18n();
const auth = useAuthStore();
const { notifyError, notifySuccess } = useNotify();
const id = useId();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

const current = ref("");
const next = ref("");
/** Change après un enregistrement : le formulaire (et ses deux saisies) repart à vide. */
const passwordKey = ref(0);
const savingPassword = ref(false);
async function savePassword() {
  savingPassword.value = true;
  try {
    await auth.changePassword({
      current_password: current.value,
      new_password: next.value,
    });
    current.value = "";
    next.value = "";
    passwordKey.value++;
    notifySuccess(t("account.password.saved"));
  } catch (e) {
    notifyError(e);
  } finally {
    savingPassword.value = false;
  }
}
</script>
