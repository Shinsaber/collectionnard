<template>
  <!-- Fil d'Ariane d'une fiche : catalogue, catalogue filtré sur le type, puis la fiche elle-même. -->
  <nav
    :aria-label="t('items.detail.breadcrumb')"
    class="-mb-2 flex flex-wrap items-center gap-2 text-sm text-muted"
  >
    <RouterLink
      to="/items"
      class="inline-flex items-center justify-center font-semibold text-link pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >{{ t("items.list.title") }}</RouterLink
    >
    <span aria-hidden="true">›</span>
    <RouterLink
      :to="{ path: '/items', query: { item_type_id: item.item_type_id } }"
      class="inline-flex items-center justify-center font-semibold text-link pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >{{ typeTitle(item.item_type, lang) || "?" }}</RouterLink
    >
    <span aria-hidden="true">›</span>
    <span aria-current="page" class="truncate">{{ title }}</span>
  </nav>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { typeTitle } from "@/lib/schema";
import type { Item } from "@/api/types";

defineProps<{ item: Item; title: string }>();
const { t } = useI18n();
const { lang } = useLang();
</script>
