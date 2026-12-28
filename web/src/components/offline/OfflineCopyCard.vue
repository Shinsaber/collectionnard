<template>
  <!-- Copie hors ligne demandée ou non : réglage du compte (audit C-029), dans « Mes données » et sur `/offline`. -->
  <section
    class="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card"
    data-test="offline-copy"
  >
    <h2 class="text-lg font-extrabold tracking-tight">
      {{ t("offline.copyTitle") }}
    </h2>
    <p :id="`${id}-help`" class="text-sm text-muted">
      {{ t("offline.copyHelp") }}
    </p>
    <ElSwitch
      :model-value="!!auth.user?.offline_copy"
      :loading="saving"
      :active-text="t('offline.copyEnabled')"
      :aria-label="t('offline.copyEnabled')"
      :aria-describedby="`${id}-help`"
      @change="change"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useNotify } from "@/composables/useNotify";
import { useAuthStore } from "@/stores/auth";

const { t } = useI18n();
const id = useId();
const auth = useAuthStore();
const { notifyError, notifySuccess } = useNotify();
const saving = ref(false);

async function change(enabled: unknown) {
  saving.value = true;
  try {
    await auth.setOfflineCopy(enabled === true);
    notifySuccess(t(enabled ? "offline.copyOn" : "offline.copyOff"));
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
