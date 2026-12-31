<template>
  <!-- Fil d'Ariane d'une fiche : catalogue, catalogue filtré sur le type, puis la fiche elle-même. -->
  <nav
    :aria-label="t('items.detail.breadcrumb')"
    class="-mb-2 flex flex-wrap items-center gap-2 text-sm text-muted"
  >
    <TextLink to="/items" class="font-semibold">{{
      t("items.list.title")
    }}</TextLink>
    <span aria-hidden="true">›</span>
    <TextLink
      :to="{ path: '/items', query: { item_type_id: item.item_type_id } }"
      class="font-semibold"
      >{{ typeTitle(item.item_type, lang) || "?" }}</TextLink
    >
    <span aria-hidden="true">›</span>
    <span aria-current="page" class="truncate">{{ title }}</span>
  </nav>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import TextLink from "@/components/common/TextLink.vue";
import { useLang } from "@/composables/useLang";
import { typeTitle } from "@/lib/schema";
import type { Item } from "@/api/types";

defineProps<{ item: Item; title: string }>();
const { t } = useI18n();
const { lang } = useLang();
</script>
