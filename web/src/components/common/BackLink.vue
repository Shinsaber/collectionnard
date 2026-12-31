<template>
  <TextLink :to="to" class="self-start text-sm font-semibold">
    <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i>
    {{ label }}
  </TextLink>
</template>

<script setup lang="ts">
// Retour vers la page d'où l'on vient, en haut d'une page.
import type { RouteLocationRaw } from "vue-router";
import TextLink from "./TextLink.vue";

defineProps<{ to: RouteLocationRaw; label: string }>();
</script>
