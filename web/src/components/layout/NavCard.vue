<template>
  <!-- Une carte, une ligne par page : le même groupe de liens dans la barre latérale et dans la feuille « Plus ». -->
  <div class="card flex shrink-0 flex-col overflow-hidden rounded-xl">
    <RouterLink
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      class="flex items-center gap-3 border-b border-line -outline-offset-2 transition-colors last:border-b-0"
      :class="[
        dense
          ? 'min-h-10 px-3 text-sm pointer-coarse:min-h-11'
          : 'min-h-13 px-4 text-[15px]',
        isNavActive(link.to, route.path)
          ? 'bg-tint font-bold text-tint-ink'
          : 'font-medium text-ink hover:bg-soft',
      ]"
      :aria-current="isNavActive(link.to, route.path) ? 'page' : undefined"
    >
      <NavIcon :name="link.icon" :size="dense ? 18 : undefined" />
      <span class="flex-1">{{ link.label }}</span>
      <i
        v-if="!dense"
        class="pi pi-angle-right text-muted"
        aria-hidden="true"
      ></i>
    </RouterLink>
  </div>
</template>

<script setup lang="ts">
import { useRoute } from "vue-router";
import NavIcon from "./NavIcon.vue";
import { isNavActive, type NavLink } from "./navigation";

// `aria-current` sur les sous-pages aussi (`/collections/:id`) : RouterLink ne le pose que sur la route exacte (audit U-047).
defineProps<{
  links: NavLink[];
  /** Barre latérale : lignes plus basses à la souris, sans chevron. */
  dense?: boolean;
}>();
const route = useRoute();
</script>
