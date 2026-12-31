<template>
  <!-- Une image de la galerie d'un formulaire (ImageGalleryField) : la choisir par défaut, la supprimer, la recadrer.
       Au toucher, supprimer et recadrer passent sous la vignette, à 44 px ; à la souris, dans ses coins, visibles au
       survol (audit U-010). -->
  <div
    class="group relative pointer-coarse:flex pointer-coarse:w-24 pointer-coarse:flex-wrap pointer-coarse:gap-2"
  >
    <button
      type="button"
      class="block overflow-hidden rounded-lg shadow-cover pointer-coarse:w-full"
      :class="{
        'ring-2 ring-primary ring-offset-2 ring-offset-surface': isDefault,
      }"
      :title="t('schema.gallery.setDefault')"
      :aria-label="t('schema.gallery.setDefaultN', { n: index + 1, category })"
      :aria-pressed="isDefault"
      @click="emit('setDefault')"
    >
      <img
        :src="thumbUrl(url)"
        :alt="`${category} ${index + 1}`"
        class="w-20 object-cover pointer-coarse:w-full"
        :style="{ aspectRatio: ratio || '1/1' }"
      />
    </button>
    <AppBadge
      v-if="isDefault"
      tone="primary"
      caps
      class="pointer-events-none absolute top-1.5 left-1.5"
      >{{ t("items.gallery.default") }}</AppBadge
    >
    <button
      type="button"
      class="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-danger text-xs text-surface shadow-control transition-opacity pointer-coarse:static pointer-coarse:size-11 lg:pointer-fine:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
      data-test="gallery-remove"
      :aria-label="t('schema.gallery.removeN', { n: index + 1, category })"
      @click="emit('remove')"
    >
      <i class="pi pi-times text-[10px]" aria-hidden="true"></i>
    </button>
    <!-- Recadrer à nouveau : le résultat s'ajoute en fin de liste, l'original reste
         (à supprimer à la main s'il ne sert plus). Seulement pour une image envoyée sur ce serveur. -->
    <button
      v-if="isUpload(url)"
      type="button"
      class="absolute -right-2 -bottom-2 flex size-6 items-center justify-center rounded-full bg-surface text-xs text-link shadow-control transition-opacity disabled:opacity-60 pointer-coarse:static pointer-coarse:size-11 lg:pointer-fine:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
      :aria-label="t('schema.gallery.recropN', { n: index + 1, category })"
      :title="t('schema.gallery.recrop')"
      :disabled="busy"
      data-test="gallery-recrop"
      @click="emit('recrop')"
    >
      <i class="pi pi-pencil text-[10px]" aria-hidden="true"></i>
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppBadge from "@/components/common/AppBadge.vue";
import { isUpload, thumbUrl } from "@/lib/uploads";

defineProps<{
  url: string;
  /** Rang dans la catégorie, à partir de 0. */
  index: number;
  /** Libellé affiché de la catégorie. */
  category: string;
  ratio?: string;
  isDefault: boolean;
  /** Un envoi est en cours dans la catégorie : pas de nouveau recadrage. */
  busy: boolean;
}>();
const emit = defineEmits<{ setDefault: []; remove: []; recrop: [] }>();
const { t } = useI18n();
</script>
