<template>
  <div
    class="@container flex flex-col gap-4 rounded-2xl bg-surface p-4.5 shadow-card"
  >
    <h2 class="text-base font-extrabold">{{ t("schema.root.heading") }}</h2>
    <!-- Nom et description affichés du méta-type (x-title / x-description) -->
    <div v-if="labels" class="grid grid-cols-1 gap-3 @md:grid-cols-2">
      <div v-for="l in LANGS" :key="l" class="flex flex-col gap-1">
        <label
          :for="`${uid}-title-${l}`"
          class="text-[13px] font-bold text-ink"
          >{{ t("schema.root.title", { lang: l.toUpperCase() }) }}</label
        >
        <ElInput
          :id="`${uid}-title-${l}`"
          :model-value="title[l] ?? ''"
          :placeholder="t('schema.root.titlePlaceholder')"
          @update:model-value="patch('title', l, String($event ?? ''))"
        />
        <label
          :for="`${uid}-desc-${l}`"
          class="text-[13px] font-bold text-ink"
          >{{ t("schema.root.description", { lang: l.toUpperCase() }) }}</label
        >
        <ElInput
          :id="`${uid}-desc-${l}`"
          :model-value="description[l] ?? ''"
          @update:model-value="patch('description', l, String($event ?? ''))"
        />
      </div>
      <span class="text-xs text-muted @md:col-span-2">{{
        t("schema.root.titleHelp")
      }}</span>
    </div>

    <!-- Gabarits du libellé des instances (x-label), un par ligne -->
    <div class="flex flex-col gap-1">
      <label :for="`${uid}-xlabel`" class="text-[13px] font-bold text-ink"
        >{{ t("schema.root.xLabel") }} (<code>x-label</code>)</label
      >
      <ElInput
        :id="`${uid}-xlabel`"
        type="textarea"
        :autosize="{ minRows: 1, maxRows: 4 }"
        :model-value="xLabel"
        :placeholder="t('schema.root.xLabelPlaceholder')"
        class="font-mono"
        @update:model-value="emit('update:xLabel', String($event ?? ''))"
      />
      <span class="text-xs text-muted">{{ t("schema.root.xLabelHelp") }}</span>
    </div>

    <!-- Relation de composition (x-completeness), types de relation seulement -->
    <div v-if="showCompleteness" class="flex flex-col gap-1">
      <ElCheckbox
        :model-value="completeness"
        data-test="x-completeness"
        @update:model-value="emit('update:completeness', Boolean($event))"
      >
        {{ t("schema.root.completeness") }} (<code>x-completeness</code>)
      </ElCheckbox>
      <span class="text-xs text-muted">{{
        t("schema.root.completenessHelp")
      }}</span>
    </div>

    <!-- Rang des relations (x-sort, audit C-008), types de relation seulement -->
    <div v-if="showSort" class="flex flex-col gap-1" data-test="x-sort">
      <label :for="`${uid}-sort`" class="text-[13px] font-bold text-ink"
        >{{ t("schema.root.sort") }} (<code>x-sort</code>)</label
      >
      <ElSelect
        :id="`${uid}-sort`"
        :model-value="sort ?? []"
        multiple
        :multiple-limit="MAX_SORT_KEYS"
        :placeholder="t('schema.root.sortPlaceholder')"
        @update:model-value="emit('update:sort', $event as string[])"
      >
        <ElOption
          v-for="o in sortOptions ?? []"
          :key="o.value"
          :label="o.label"
          :value="o.value"
        />
      </ElSelect>
      <span class="text-xs text-muted">{{ t("schema.root.sortHelp") }}</span>
    </div>

    <!-- Masqué par défaut dans le catalogue (x-unlisted), types d'item seulement -->
    <div v-if="showUnlisted" class="flex flex-col gap-1">
      <ElCheckbox
        :model-value="unlisted"
        data-test="x-unlisted"
        class="h-auto! whitespace-normal!"
        @update:model-value="emit('update:unlisted', Boolean($event))"
      >
        {{ t("schema.root.unlisted") }} (<code>x-unlisted</code>)
      </ElCheckbox>
      <span class="text-xs text-muted">{{
        t("schema.root.unlistedHelp")
      }}</span>
    </div>

    <!-- Prêts possibles (x-lendable, P7-3), types de collection seulement -->
    <div v-if="showLendable" class="flex flex-col gap-1">
      <ElCheckbox
        :model-value="lendable"
        data-test="x-lendable"
        @update:model-value="emit('update:lendable', Boolean($event))"
      >
        {{ t("schema.root.lendable") }} (<code>x-lendable</code>)
      </ElCheckbox>
      <span class="text-xs text-muted">{{
        t("schema.root.lendableHelp")
      }}</span>
    </div>

    <!-- Cadeaux réservables (x-reservable, P7-4), types de collection seulement -->
    <div v-if="showLendable" class="flex flex-col gap-1">
      <ElCheckbox
        :model-value="reservable"
        data-test="x-reservable"
        @update:model-value="emit('update:reservable', Boolean($event))"
      >
        {{ t("schema.root.reservable") }} (<code>x-reservable</code>)
      </ElCheckbox>
      <span class="text-xs text-muted">{{
        t("schema.root.reservableHelp")
      }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId } from "vue";
import { useI18n } from "vue-i18n";
import { LANGS } from "@/i18n/langs";
import { MAX_SORT_KEYS } from "@/lib/schema";

// En-tête du SchemaBuilder : extensions racine du schéma — nom et description
// affichés du méta-type par langue (`x-title`, `x-description`), gabarit `x-label` et,
// pour un type de relation, la composition `x-completeness` et le rang `x-sort` ; pour un type de collection, les prêts `x-lendable` et les cadeaux `x-reservable`.
// Les langues hors `LANGS` présentes dans les objets sont conservées par le parent.
const props = defineProps<{
  xLabel: string;
  title: Record<string, string>;
  description: Record<string, string>;
  /** Affiche les saisies par langue (feature `labels` du builder). */
  labels: boolean;
  completeness?: boolean;
  /** Affiche la case x-completeness (feature `completeness` : types de relation). */
  showCompleteness?: boolean;
  /** Clés de `x-sort`, choisies parmi `sortOptions` (les champs numériques du schéma). */
  sort?: string[];
  sortOptions?: { value: string; label: string }[];
  /** Affiche la saisie de x-sort (feature `completeness` : types de relation). */
  showSort?: boolean;
  unlisted?: boolean;
  /** Affiche la case x-unlisted (feature `unlisted` : types d'item). */
  showUnlisted?: boolean;
  lendable?: boolean;
  reservable?: boolean;
  /** Affiche les cases x-lendable et x-reservable (feature `lendable` : types de collection, P7-3 / P7-4). */
  showLendable?: boolean;
}>();

const emit = defineEmits<{
  "update:xLabel": [value: string];
  "update:title": [value: Record<string, string>];
  "update:description": [value: Record<string, string>];
  "update:completeness": [value: boolean];
  "update:sort": [value: string[]];
  "update:unlisted": [value: boolean];
  "update:lendable": [value: boolean];
  "update:reservable": [value: boolean];
}>();

const { t } = useI18n();
const uid = useId();

function patch(which: "title" | "description", l: string, value: string) {
  const next = { ...props[which], [l]: value };
  if (!value) delete next[l];
  if (which === "title") emit("update:title", next);
  else emit("update:description", next);
}
</script>
