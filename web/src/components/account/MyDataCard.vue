<template>
  <section
    class="flex flex-col gap-6 rounded-2xl bg-surface p-5 shadow-card"
    aria-labelledby="my-data-title"
  >
    <!-- Phase 8, lot 2 (RGPD) : export, rectification de l'adresse e-mail, suppression du compte. `leaving` : la
       carte de qui refuse une nouvelle version des conditions (audit S-026), qui peut partir et emporter ses données,
       mais plus rien écrire d'autre. -->
    <div class="flex flex-col gap-1">
      <h2 id="my-data-title" class="text-lg font-extrabold tracking-tight">
        {{ t("account.myData.title") }}
      </h2>
      <p class="text-sm text-muted">
        {{
          leaving ? t("account.myData.leaveIntro") : t("account.myData.intro")
        }}
      </p>
    </div>

    <div class="flex flex-col items-start gap-2">
      <h3 class="font-bold">{{ t("account.myData.exportTitle") }}</h3>
      <p class="text-sm text-muted">{{ t("account.myData.exportHelp") }}</p>
      <ElButton
        :loading="exporting"
        data-test="export-account"
        @click="exportData"
        >{{ t("account.myData.export") }}</ElButton
      >
    </div>

    <form
      v-if="!leaving"
      :key="emailKey"
      class="flex max-w-sm flex-col gap-3"
      data-test="email-form"
      @submit.prevent="saveEmail"
    >
      <h3 class="font-bold">{{ t("account.myData.emailTitle") }}</h3>
      <p class="text-sm text-muted">
        {{ t("account.myData.emailCurrent", { email: auth.user?.email }) }}
      </p>
      <div class="flex flex-col gap-1.5">
        <label :for="`${id}-email`" :class="labelClass">{{
          t("account.myData.emailNew")
        }}</label>
        <ElInput
          :id="`${id}-email`"
          v-model="email"
          size="large"
          type="email"
          autocomplete="email"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <label :for="`${id}-email-password`" :class="labelClass">{{
          t("account.myData.password")
        }}</label>
        <ElInput
          :id="`${id}-email-password`"
          v-model="emailPassword"
          size="large"
          type="password"
          show-password
          autocomplete="current-password"
        />
      </div>
      <ElButton
        type="primary"
        native-type="submit"
        class="self-start"
        :loading="savingEmail"
        :disabled="!email.trim() || !emailPassword"
        >{{ t("account.myData.emailSubmit") }}</ElButton
      >
    </form>

    <div class="flex flex-col items-start gap-2">
      <h3 class="font-bold">{{ t("account.myData.deleteTitle") }}</h3>
      <p class="text-sm text-muted">{{ t("account.myData.deleteHelp") }}</p>
      <ElButton
        type="danger"
        plain
        data-test="delete-account"
        @click="deleteOpen = true"
        >{{ t("account.myData.delete") }}</ElButton
      >
    </div>

    <ElDialog
      v-model="deleteOpen"
      :title="t('account.myData.dialogTitle')"
      width="520px"
      @closed="resetDelete"
    >
      <div class="flex flex-col gap-4">
        <div class="flex flex-col items-start gap-2">
          <p>{{ t("account.myData.dialogExport") }}</p>
          <ElButton :loading="exporting" @click="exportData">{{
            t("account.myData.export")
          }}</ElButton>
        </div>
        <div class="flex flex-col gap-1">
          <ElCheckbox v-model="erase" data-test="erase-contributions">{{
            t("account.myData.erase")
          }}</ElCheckbox>
          <small class="text-xs text-muted">{{
            t("account.myData.eraseHelp")
          }}</small>
        </div>
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-delete-password`" :class="labelClass">{{
            t("account.myData.password")
          }}</label>
          <ElInput
            :id="`${id}-delete-password`"
            v-model="deletePassword"
            size="large"
            type="password"
            show-password
            autocomplete="current-password"
          />
        </div>
      </div>
      <template #footer>
        <ElButton text @click="deleteOpen = false">{{
          t("common.cancel")
        }}</ElButton>
        <ElButton
          type="danger"
          :disabled="!deletePassword"
          :loading="deleting"
          data-test="confirm-delete"
          @click="deleteAccount"
          >{{ t("account.myData.confirmDelete") }}</ElButton
        >
      </template>
    </ElDialog>
  </section>
</template>

<script setup lang="ts">
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { meApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useNotify } from "@/composables/useNotify";

defineProps<{
  /** Refus d'une nouvelle version des conditions : télécharger et partir seulement (audit S-026). */
  leaving?: boolean;
}>();

const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const { confirm } = useConfirmDialog();
const { notifyError, notifySuccess } = useNotify();
const id = useId();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

const exporting = ref(false);
async function exportData() {
  exporting.value = true;
  try {
    await meApi.exportAccount();
  } catch (e) {
    notifyError(e);
  } finally {
    exporting.value = false;
  }
}

const email = ref("");
const emailPassword = ref("");
/** Recrée le formulaire une fois l'adresse changée : champs vides, gestionnaire de mots de passe prévenu. */
const emailKey = ref(0);
const savingEmail = ref(false);
async function saveEmail() {
  savingEmail.value = true;
  try {
    const user = await meApi.changeEmail({
      email: email.value.trim(),
      current_password: emailPassword.value,
    });
    if (auth.user) auth.user.email = user.email;
    email.value = "";
    emailPassword.value = "";
    emailKey.value++;
    notifySuccess(t("account.myData.emailChanged"));
  } catch (e) {
    notifyError(e);
  } finally {
    savingEmail.value = false;
  }
}

const deleteOpen = ref(false);
const erase = ref(false);
const deletePassword = ref("");
const deleting = ref(false);
function resetDelete() {
  erase.value = false;
  deletePassword.value = "";
}
async function deleteAccount() {
  const ok = await confirm({
    message: t("account.myData.confirmQuestion"),
    confirmText: t("account.myData.confirmDelete"),
    danger: true,
  });
  if (!ok) return;
  deleting.value = true;
  try {
    await auth.deleteAccount({
      password: deletePassword.value,
      erase_contributions: erase.value,
    });
    deleteOpen.value = false;
    notifySuccess(t("account.myData.deleted"));
    await router.replace({ name: "login" });
  } catch (e) {
    notifyError(e);
  } finally {
    deleting.value = false;
  }
}
</script>
