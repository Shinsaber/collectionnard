<template>
  <!-- Choix d'une de mes collections : cartes radio (cible tactile pleine largeur). -->
  <fieldset class="flex flex-col gap-2">
    <legend
      class="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted"
    >
      {{ t("items.addToCollection.collection") }}
    </legend>
    <label
      v-for="c in collections"
      :key="c.id"
      class="flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] bg-surface px-3.5 transition-shadow"
      :class="
        selected === c.id
          ? 'shadow-[0_0_0_2px_var(--c-primary)]'
          : 'shadow-card'
      "
    >
      <input
        v-model="selected"
        type="radio"
        :name="name"
        :value="c.id"
        class="size-5 accent-primary"
      />
      <span class="flex min-w-0 flex-col">
        <span class="truncate text-[15px] font-bold">{{ c.name }}</span>
        <span class="text-xs text-muted">{{
          typeTitle(c.collection_type, lang) || "?"
        }}</span>
      </span>
    </label>
  </fieldset>
</template>

<script setup lang="ts">
import { useId } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { typeTitle } from "@/lib/schema";
import type { Collection } from "@/api/types";

defineProps<{ collections: Collection[] }>();
const selected = defineModel<string | null>({ required: true });

const { t } = useI18n();
const { lang } = useLang();
const name = useId();
</script>
