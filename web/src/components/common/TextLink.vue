<template>
  <component
    :is="target.is"
    v-bind="target.attrs"
    class="text-link"
    :class="[
      inline
        ? ''
        : 'inline-flex min-h-6 items-center gap-1.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
      { underline },
    ]"
  >
    <slot />
  </component>
</template>

<script setup lang="ts">
// Lien d'action : page de l'application (`to`), adresse (`href`), ou bouton sans l'un ni l'autre. La zone de toucher
// est comprise ; graisse et taille du texte viennent de la page.
import { computed } from "vue";
import { RouterLink, type RouteLocationRaw } from "vue-router";

const props = defineProps<{
  to?: RouteLocationRaw;
  href?: string;
  /** Au milieu d'une phrase : le lien suit le texte, sans zone de toucher à lui (WCAG 2.5.8, « Inline »). */
  inline?: boolean;
  /** Souligné : le seul lien d'un texte, que la couleur ne suffit pas à montrer. */
  underline?: boolean;
}>();

// Seul l'attribut utile est transmis : un `href` vide effacerait celui que calcule RouterLink.
const target = computed(() => {
  if (props.to) return { is: RouterLink, attrs: { to: props.to } };
  if (props.href) return { is: "a", attrs: { href: props.href } };
  return { is: "button", attrs: { type: "button" } };
});
</script>
