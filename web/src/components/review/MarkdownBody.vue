<!-- eslint-disable vue/no-v-html -- seul v-html du projet : source rendu puis assaini par lib/markdown.ts -->
<template>
  <div class="review-body" v-html="html" />
</template>

<script setup lang="ts">
// Texte d'un membre en Markdown restreint (avis, commentaire) : le serveur garde le source, le rendu se fait ici.
// C'est le seul endroit où du HTML est injecté dans la page ; sa sûreté repose sur lib/markdown.ts (markdown-it
// sans HTML brut, puis DOMPurify en liste blanche de balises et d'attributs) et sur la CSP, qui interdit tout
// script en ligne. Tout nouveau rendu de texte d'utilisateur passe par ce composant (garde G7, audit S-014).
// Une seule racine, sans commentaire à côté d'elle : la classe et les attributs du parent s'y appliquent.
import { computed } from "vue";
import { renderMarkdown } from "@/lib/markdown";

// `document` : texte légal d'un admin (Phase 8), titres et liens internes en plus (`lib/markdown.ts`).
const props = defineProps<{ source: string; document?: boolean }>();
const html = computed(() =>
  renderMarkdown(props.source, { document: props.document }),
);
</script>
