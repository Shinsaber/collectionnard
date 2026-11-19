<template>
  <!-- Commandes du recadrage (ImageCropDialog) : rotation, ajustement, et le cadre agrandi, réduit ou déplacé par
       boutons, pour qui ne peut pas le glisser ou travaille au clavier (WCAG 2.5.7, audit U-024). -->
  <div class="btn-row mt-3 flex flex-wrap items-center gap-2">
    <ElButton
      :aria-label="t('schema.gallery.rotateLeft')"
      :disabled="!ready"
      @click="emit('rotate', -90)"
    >
      <i class="pi pi-replay" aria-hidden="true"></i>
    </ElButton>
    <ElButton
      :aria-label="t('schema.gallery.rotateRight')"
      :disabled="!ready"
      @click="emit('rotate', 90)"
    >
      <i class="pi pi-refresh" aria-hidden="true"></i>
    </ElButton>
    <ElButton :disabled="!ready" @click="emit('fit')">
      <i class="pi pi-expand mr-2" aria-hidden="true"></i>
      {{ t("schema.gallery.fitImage") }}
    </ElButton>
    <div
      class="btn-row flex flex-wrap gap-2"
      role="group"
      :aria-label="t('schema.gallery.frame')"
      data-test="crop-frame"
    >
      <ElButton
        v-for="b in FRAME"
        :key="b.key"
        :aria-label="t(`schema.gallery.frameActions.${b.key}`)"
        :title="t(`schema.gallery.frameActions.${b.key}`)"
        :disabled="!ready"
        :data-test="`crop-${b.key}`"
        @click="b.zoom ? emit('zoom', b.zoom) : emit('move', b.dx, b.dy)"
      >
        <i class="pi" :class="b.icon" aria-hidden="true"></i>
      </ElButton>
    </div>
    <span class="ml-auto text-xs text-muted">{{ hint }}</span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

defineProps<{
  /** Le recadrage est prêt (image chargée). */
  ready: boolean;
  /** Consigne affichée à droite (ratio du cadre). */
  hint: string;
}>();
const emit = defineEmits<{
  rotate: [deg: number];
  fit: [];
  /** Facteur de cropperjs : positif agrandit le cadre, négatif le réduit. */
  zoom: [scale: number];
  /** Déplacement du cadre, en pixels de la scène. */
  move: [dx: number, dy: number];
}>();
const { t } = useI18n();

/** Pas d'un déplacement du cadre, en pixels de la scène. */
const STEP = 10;
const FRAME = [
  { key: "zoomIn", icon: "pi-search-plus", zoom: 0.1, dx: 0, dy: 0 },
  { key: "zoomOut", icon: "pi-search-minus", zoom: -0.1, dx: 0, dy: 0 },
  { key: "left", icon: "pi-arrow-left", zoom: 0, dx: -STEP, dy: 0 },
  { key: "up", icon: "pi-arrow-up", zoom: 0, dx: 0, dy: -STEP },
  { key: "down", icon: "pi-arrow-down", zoom: 0, dx: 0, dy: STEP },
  { key: "right", icon: "pi-arrow-right", zoom: 0, dx: STEP, dy: 0 },
] as const;
</script>
