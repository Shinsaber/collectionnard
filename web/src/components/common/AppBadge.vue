<template>
  <span
    class="inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5"
    :class="[
      TONES[tone],
      caps ? 'font-mono text-[11px] leading-4 uppercase' : 'text-xs',
      { 'font-semibold': !caps && tone !== 'soft' },
    ]"
    ><slot
  /></span>
</template>

<script setup lang="ts">
// Pastille : état, compte ou valeur courte. La couleur ne dit jamais seule l'état : le texte le dit aussi.
import type { BadgeTone } from "@/lib/badge";

withDefaults(
  defineProps<{
    tone?: BadgeTone;
    /** Étiquette en petites capitales : état d'un dossier, nature d'un changement. */
    caps?: boolean;
  }>(),
  { tone: "tint" },
);

const TONES: Record<BadgeTone, string> = {
  tint: "bg-tint text-tint-ink",
  soft: "bg-soft text-ink",
  muted: "bg-soft text-muted",
  accent: "bg-accent text-accent-ink",
  primary: "bg-primary text-primary-ink",
  danger: "bg-danger/12 text-danger",
};
</script>
