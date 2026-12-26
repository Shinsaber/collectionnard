<template>
  <!-- Fiche d'un item : collections de l'utilisateur qui le contiennent, avec leurs attributs contextuels. -->
  <section class="flex flex-col gap-3">
    <!-- Dans un onglet (`bare`), le titre reste pour les lecteurs d'écran : un h2 par panneau (audit U-046). -->
    <h2 :class="bare ? 'sr-only' : 'text-lg font-extrabold tracking-tight'">
      {{ t("items.detail.inYourCollections") }}
    </h2>
    <article
      v-for="m in memberships"
      :key="m.lot_id"
      class="flex flex-col gap-3 rounded-2xl bg-surface p-4.5 shadow-card"
    >
      <div class="flex min-w-0 flex-col">
        <RouterLink
          :to="`/collections/${m.collection.id}`"
          class="truncate text-base font-bold text-ink hover:text-link"
          >{{ m.collection.name }}</RouterLink
        >
        <span class="text-[13px] text-muted"
          >{{ typeTitle(m.collection.collection_type, lang) || "?" }}
          <template v-if="m.quantity > 1">
            · {{ t("collections.lots.copies", m.quantity) }}</template
          ></span
        >
      </div>
      <dl v-if="keysOf(m).length" class="flex flex-col gap-2">
        <div
          v-for="key in keysOf(m)"
          :key="key"
          class="flex justify-between gap-3 text-sm"
        >
          <dt class="text-muted">{{ fieldLabel(schemaOf(m), key, lang) }}</dt>
          <dd class="text-right font-medium">
            {{ fieldValue(schemaOf(m), key, m.attributes[key], lang) }}
          </dd>
        </div>
      </dl>
      <!-- Photos de l'exemplaire (galeries du type de collection, lot M5) -->
      <div
        v-for="key in galleryKeysOf(m)"
        :key="key"
        class="flex flex-col gap-1.5 text-sm"
      >
        <span class="text-muted">{{ fieldLabel(schemaOf(m), key, lang) }}</span>
        <GalleryThumbs
          :urls="galleryUrls(schemaOf(m), m.attributes, key)"
          :label="fieldLabel(schemaOf(m), key, lang)"
          :size="56"
          :max="6"
        />
      </div>
    </article>
    <LoadError v-if="error" :error="error" @retry="emit('retry')" />
    <button
      v-else
      type="button"
      class="flex min-h-13 items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-dash px-4.5 py-3 text-left text-sm text-muted hover:border-primary hover:text-link"
      @click="emit('add')"
    >
      <i class="pi pi-plus text-xs" aria-hidden="true"></i>
      {{
        memberships.length
          ? t("items.detail.addToCollection")
          : t("items.detail.notInCollection")
      }}
    </button>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import {
  fieldLabel,
  fieldValue,
  galleryUrls,
  isImageGallery,
  orderedKeys,
  typeTitle,
} from "@/lib/schema";
import type { Schema } from "@/lib/schema";
import LoadError from "@/components/common/LoadError.vue";
import GalleryThumbs from "@/components/common/GalleryThumbs.vue";
import type { ItemCollectionMembership } from "@/api/types";

defineProps<{
  memberships: ItemCollectionMembership[];
  /** Échec du chargement, montré à la place des collections (audit U-027). */
  error?: unknown;
  /** Sans titre (dans l'onglet « Dans mes collections » de la fiche). */
  bare?: boolean;
}>();
const emit = defineEmits<{ add: []; retry: [] }>();

const { t } = useI18n();
const { lang } = useLang();

function schemaOf(m: ItemCollectionMembership): Schema | undefined {
  return m.collection.collection_type?.attributes_schema as Schema | undefined;
}

/** Attributs renseignés (hors galeries), dans l'ordre du schéma du type de collection. */
function keysOf(m: ItemCollectionMembership): string[] {
  return orderedKeys(schemaOf(m), m.attributes).filter(
    (k) => k in m.attributes && !isImageGallery(schemaOf(m), k),
  );
}

/** Galeries qui ont au moins une image. */
function galleryKeysOf(m: ItemCollectionMembership): string[] {
  return orderedKeys(schemaOf(m), m.attributes).filter(
    (k) =>
      isImageGallery(schemaOf(m), k) &&
      galleryUrls(schemaOf(m), m.attributes, k).length > 0,
  );
}
</script>
