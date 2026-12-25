<template>
  <span
    class="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-tint pr-1 pl-3 text-sm text-tint-ink pointer-coarse:min-h-11"
  >
    <!-- Audit U-062 : la croix d'`ElTag` se nomme « Fermer le tag » et fait 14 px. Le bouton dit ici ce qu'il retire. -->
    <span class="min-w-0 break-words"><slot></slot></span>
    <button
      type="button"
      class="flex size-6 shrink-0 items-center justify-center rounded-full pointer-coarse:size-11"
      :aria-label="removeLabel"
      @click="emit('remove', $event)"
    >
      <i class="pi pi-times text-xs" aria-hidden="true"></i>
    </button>
  </span>
</template>

<script setup lang="ts">
// Étiquette d'un choix ou d'un filtre actif, avec son bouton pour le retirer.
defineProps<{
  /** Nom du bouton : « Retirer Dragon Ball ». */
  removeLabel: string;
}>();
const emit = defineEmits<{ remove: [event: MouseEvent] }>();
</script>
