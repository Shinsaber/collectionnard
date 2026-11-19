<template>
  <!-- Région d'annonce commune (audit U-028) : toujours présente, elle dit aux lecteurs d'écran le résultat d'une
       recherche, d'un filtrage ou d'un import, que la page affiche sans l'annoncer. -->
  <div
    role="status"
    aria-live="polite"
    aria-atomic="true"
    class="sr-only"
    data-test="announce"
  >
    {{ message }}
  </div>
</template>

<script setup lang="ts">
import { useAnnounce } from "@/composables/useAnnounce";

const { message } = useAnnounce();
</script>
