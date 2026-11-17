<template>
  <!-- Loupe du redressement (PerspectiveEditor) : le voisinage du coin déplacé, agrandi, dans l'angle opposé au
       doigt, avec le contour et une croisée sur le coin. -->
  <svg
    :viewBox="loupe.viewBox"
    class="pointer-events-none absolute top-2 size-32 rounded-lg bg-ink shadow-cover ring-2 ring-surface"
    :class="loupe.right ? 'right-2' : 'left-2'"
    aria-hidden="true"
    data-test="perspective-loupe"
  >
    <image
      :href="href"
      :width="size.width"
      :height="size.height"
      preserveAspectRatio="none"
    />
    <polygon
      :points="points"
      class="fill-none stroke-surface"
      :stroke-width="loupe.stroke"
    />
    <line
      :x1="loupe.x - loupe.arm"
      :y1="loupe.y"
      :x2="loupe.x + loupe.arm"
      :y2="loupe.y"
      class="stroke-primary"
      :stroke-width="loupe.stroke"
    />
    <line
      :x1="loupe.x"
      :y1="loupe.y - loupe.arm"
      :x2="loupe.x"
      :y2="loupe.y + loupe.arm"
      class="stroke-primary"
      :stroke-width="loupe.stroke"
    />
  </svg>
</template>

<script lang="ts">
export interface Loupe {
  /** Fenêtre montrée, en pixels de l'image. */
  viewBox: string;
  /** Coin déplacé. */
  x: number;
  y: number;
  /** Demi-longueur de la croisée et épaisseur des traits. */
  arm: number;
  stroke: number;
  /** Loupe à droite : le coin est en haut à gauche. */
  right: boolean;
}
</script>

<script setup lang="ts">
defineProps<{
  loupe: Loupe;
  /** Aperçu de la photo. */
  href: string;
  size: { width: number; height: number };
  /** Contour du quadrilatère (`x,y x,y …`). */
  points: string;
}>();
</script>
