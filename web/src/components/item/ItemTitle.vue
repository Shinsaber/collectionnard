<template>
  <!-- Titre d'un item et son type dessous, dans un seul lien : 44 px au toucher, sans vide entre les deux. -->
  <component
    :is="to ? RouterLink : 'div'"
    :to="to"
    class="group/link flex min-w-0 flex-col justify-center gap-0.5"
    :class="{ 'pointer-coarse:min-h-11': to }"
  >
    <span
      class="break-words text-[15px] font-bold leading-tight text-ink"
      :class="{ 'group-hover/link:text-link': to }"
      >{{ label }}</span
    >
    <span v-if="type" class="font-mono text-xs uppercase text-muted">{{
      type
    }}</span>
  </component>
</template>

<script setup lang="ts">
import { RouterLink } from "vue-router";

defineProps<{ label: string; type?: string; to?: string }>();
</script>
