<template>
  <section class="flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-card">
    <div class="flex flex-col gap-1">
      <h2 class="text-lg font-extrabold tracking-tight">
        {{ t("account.reserved.title") }}
      </h2>
      <p class="text-sm text-muted">{{ t("account.reserved.help") }}</p>
    </div>

    <form
      class="flex flex-wrap items-end gap-3"
      data-test="reserved-form"
      @submit.prevent="release"
    >
      <div class="flex min-w-48 flex-col gap-1.5">
        <label :for="`${id}-name`" :class="labelClass">{{
          t("account.reserved.username")
        }}</label>
        <ElInput
          :id="`${id}-name`"
          v-model="name"
          class="font-mono"
          :class="{ 'is-error': !!error }"
          maxlength="100"
          autocomplete="off"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? `${id}-error` : undefined"
          @input="error = ''"
        />
      </div>
      <ElButton
        native-type="submit"
        :loading="busy"
        :disabled="!name.trim()"
        data-test="release"
      >
        {{ t("account.reserved.release") }}
      </ElButton>
    </form>
    <small
      v-if="error"
      :id="`${id}-error`"
      class="text-xs text-danger"
      role="alert"
      >{{ error }}</small
    >
  </section>
</template>

<script setup lang="ts">
// Audit S-023 (décision du mainteneur du 2026-12-22) : le nom d'un compte supprimé reste réservé un an, ancien
// titulaire compris. L'admin qui l'a reconnu libère son nom avant de l'inviter. Aucune liste : l'admin tape le nom
// qu'on lui demande.
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { extractApiError, userApi } from "@/api/client";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";

const { t } = useI18n();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const id = useId();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

const name = ref("");
const busy = ref(false);
const error = ref("");

async function release() {
  const value = name.value.trim();
  if (!value || busy.value) return;
  const ok = await confirm({
    message: t("account.reserved.confirm", { name: value }),
    confirmText: t("account.reserved.release"),
  });
  if (!ok) return;
  busy.value = true;
  try {
    await userApi.releaseUsername(value);
    notifySuccess(t("account.reserved.released", { name: value }));
    name.value = "";
  } catch (e) {
    if (extractApiError(e).code === "not_found") {
      error.value = t("account.reserved.notReserved", { name: value });
    } else {
      notifyError(e);
    }
  } finally {
    busy.value = false;
  }
}
</script>
