<template>
  <section class="flex flex-col gap-3" aria-labelledby="storage-title">
    <!-- Registre des stockages du navigateur (lib/storage.ts), lu par la politique de confidentialité : il ne peut pas
       s'écarter de ce que fait l'application (garde G13). -->
    <h2 id="storage-title" class="text-lg font-bold">
      {{ t("legal.storage.title") }}
    </h2>
    <p class="text-sm text-muted">{{ t("legal.storage.intro") }}</p>
    <ul class="grid gap-3 sm:grid-cols-2" data-test="storage-list">
      <li
        v-for="[id, entry] in entries"
        :key="id"
        class="flex flex-col gap-2 rounded-2xl bg-surface p-4 shadow-card"
      >
        <p class="font-bold">{{ t(`legal.storage.purposes.${id}`) }}</p>
        <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt class="text-muted">{{ t("legal.storage.area") }}</dt>
          <dd>
            {{ t(`legal.storage.areas.${entry.area}`) }} ·
            <code class="font-mono text-xs">{{ entry.key }}</code>
          </dd>
          <dt class="text-muted">{{ t("legal.storage.lifetime") }}</dt>
          <dd>{{ t(`legal.storage.lifetimes.${entry.lifetime}`) }}</dd>
          <dt class="text-muted">{{ t("legal.storage.exemption") }}</dt>
          <dd>{{ t(`legal.storage.exemptions.${entry.exemption}`) }}</dd>
        </dl>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { STORAGE, type StorageEntry } from "@/lib/storage";

const { t } = useI18n();
const entries = Object.entries(STORAGE) as [string, StorageEntry][];
</script>
