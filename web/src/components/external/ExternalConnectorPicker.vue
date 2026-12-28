<template>
  <fieldset
    ref="group"
    :disabled="busy"
    class="mb-5 flex flex-wrap items-center gap-2 disabled:opacity-60"
  >
    <!-- Audit U-060 : radios natives, que les flèches parcourent ; le changement se confirme quand il ferait perdre un choix. -->
    <legend class="sr-only">{{ t("admin.external.connector") }}</legend>
    <label
      v-for="c in connectors"
      :key="c.id"
      class="flex min-h-8 cursor-pointer in-disabled:cursor-default items-center rounded-full px-3.5 py-1.5 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary pointer-coarse:min-h-11"
      :class="
        modelValue === c.id
          ? 'bg-primary text-primary-ink'
          : 'bg-surface text-ink shadow-card'
      "
    >
      <input
        type="radio"
        class="sr-only"
        :name="uid"
        :value="c.id"
        :checked="modelValue === c.id"
        @change="choose(c.id)"
      />
      {{ t(`admin.external.connectors.${c.id}.title`) }}
    </label>
  </fieldset>
</template>

<script setup lang="ts">
// Sorte de collection à importer : un connecteur par domaine (BD / manga, romans…). En changer repart à zéro.
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import type { ConnectorInfo } from "@/api/types";

const props = defineProps<{
  connectors: ConnectorInfo[];
  modelValue: string;
  /** Un choix, une sélection ou des corrections seraient perdus. */
  dirty: boolean;
  /** Aperçu ou écriture en cours : la réponse attendue est celle de la source choisie (audit Q-055). */
  busy?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [id: string] }>();

const { t } = useI18n();
const { confirm } = useConfirmDialog();
const uid = useId();
const group = ref<HTMLElement | null>(null);

async function choose(id: string) {
  const ok =
    !props.dirty ||
    (await confirm({
      message: t("admin.external.connectorChange"),
      confirmText: t("admin.external.connectorChangeOk"),
      danger: true,
    }));
  if (ok) return emit("update:modelValue", id);
  // Le navigateur a déjà coché l'autre radio, que Vue croit inchangée.
  group.value
    ?.querySelectorAll<HTMLInputElement>("input")
    .forEach((i) => (i.checked = i.value === props.modelValue));
}
</script>
