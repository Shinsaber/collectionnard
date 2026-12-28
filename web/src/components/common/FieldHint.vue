<template>
  <small :id="id" class="flex flex-col gap-0.5 text-xs text-muted">
    <!-- Ligne d'aide sous un champ généré, reliée à son contrôle par `aria-describedby` (DynamicForm). -->
    <span v-if="field.help" data-test="field-help">{{ field.help }}</span>
    <span v-if="field.example">
      {{ t("schema.form.example") }}
      <code class="font-mono break-all">{{ field.example }}</code>
    </span>
    <span v-if="field.thirdParty">{{ t("schema.form.thirdParty") }}</span>
  </small>
</template>

<script setup lang="ts">
// Aide du champ (`x-help`), exemple d'un champ saisi en JSON (audit U-053), mention d'un texte d'un tiers
// (`x-third-party`, lot M6).
import { useI18n } from "vue-i18n";
import type { SchemaField } from "@/lib/formFields";

defineProps<{ id: string; field: SchemaField }>();
const { t } = useI18n();
</script>
