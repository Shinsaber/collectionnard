<template>
  <!-- Étape « Vérifier » d'une fusion (version 1.0, lot 7) : la fiche gardée, les champs en désaccord, ce qui suit. -->
  <div class="flex flex-col gap-5">
    <p class="rounded-[10px] bg-danger/12 px-3.5 py-2.5 text-sm text-danger">
      <i class="pi pi-exclamation-triangle mr-2" aria-hidden="true"></i
      >{{ t("merge.irreversible") }}
    </p>

    <fieldset class="flex flex-col gap-2">
      <legend class="text-sm font-bold">{{ t("merge.keep") }}</legend>
      <p class="text-sm text-muted">{{ t("merge.keepHelp") }}</p>
      <label
        v-for="c in candidates"
        :key="c.item.id"
        class="flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] bg-surface px-3.5 py-2 transition-shadow"
        :class="ring(keep === c.item.id)"
        data-test="merge-keep"
      >
        <input
          v-model="keep"
          type="radio"
          :name="`${uid}-keep`"
          :value="c.item.id"
          class="size-5 shrink-0 accent-primary"
        />
        <ItemCover
          :item="c.item"
          :label="itemLabel(c.item, lang)"
          :width="32"
        />
        <span class="flex min-w-0 flex-col">
          <span class="text-[15px] font-bold break-words">{{
            itemLabel(c.item, lang)
          }}</span>
          <span class="text-xs text-muted"
            >{{ c.name }} ·
            {{ t("merge.createdOn", { date: day(c.item.created_at) }) }}</span
          >
        </span>
      </label>
    </fieldset>

    <section class="flex flex-col gap-3" data-test="merge-conflicts">
      <template v-if="report.conflicts.length">
        <h4 class="text-sm font-bold">{{ t("merge.conflicts") }}</h4>
        <p class="text-sm text-muted">{{ t("merge.conflictsHelp") }}</p>
        <fieldset
          v-for="key in report.conflicts"
          :key="key"
          class="flex flex-col gap-1.5"
          :data-test="`conflict-${key}`"
        >
          <legend class="mb-1 text-sm font-medium">
            {{ fieldLabel(schema, key, lang, "pretty") }}
          </legend>
          <label
            v-for="side in sides"
            :key="side.name"
            class="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] bg-surface px-3 py-1.5 transition-shadow"
            :class="ring(fromRetired.includes(key) === side.retired)"
          >
            <input
              type="radio"
              :name="`${uid}-${key}`"
              :checked="fromRetired.includes(key) === side.retired"
              class="size-5 shrink-0 accent-primary"
              @change="choose(key, side.retired)"
            />
            <span class="flex min-w-0 flex-col">
              <span class="line-clamp-4 text-sm [overflow-wrap:anywhere]">{{
                conflictText(
                  schema,
                  key,
                  side.item.attributes[key],
                  side.other.attributes[key],
                  lang,
                )
              }}</span>
              <span class="text-xs text-muted">{{ side.name }}</span>
            </span>
          </label>
        </fieldset>
      </template>
      <p v-else class="text-sm text-muted">{{ t("merge.noConflict") }}</p>
    </section>

    <section class="flex flex-col gap-1.5" data-test="merge-effects">
      <h4 class="text-sm font-bold">{{ t("merge.effects") }}</h4>
      <ul v-if="counts.length" class="list-disc pl-5 text-sm">
        <li v-for="c in counts" :key="c">
          {{ t(`merge.counts.${c}`, { n: report[c] }, report[c]) }}
        </li>
      </ul>
      <p v-else class="text-sm text-muted">{{ t("merge.nothing") }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { conflictText, MERGE_COUNTS } from "@/lib/merge";
import { fieldLabel, itemLabel, type Schema } from "@/lib/schema";
import ItemCover from "@/components/item/ItemCover.vue";
import type { Item, ItemMergeReport } from "@/api/types";

const props = defineProps<{
  /** Fiche d'où l'on est parti. */
  current: Item;
  /** Fiche trouvée. */
  duplicate: Item;
  report: ItemMergeReport;
}>();
/** Identifiant de la fiche gardée. */
const keep = defineModel<string>("keep", { required: true });
/** Champs en désaccord qui prennent la valeur de la fiche retirée. */
const fromRetired = defineModel<string[]>("fromRetired", { required: true });

const { t } = useI18n();
const { lang } = useLang();
const uid = useId();

const candidates = computed(() => [
  { item: props.current, name: t("merge.current") },
  { item: props.duplicate, name: t("merge.duplicate") },
]);
const schema = computed(
  () => props.current.item_type?.attributes_schema as Schema | undefined,
);
/** Les deux côtés d'un désaccord, selon l'aperçu affiché (pas le choix dont l'aperçu se calcule encore). */
const sides = computed(() => {
  const kept =
    props.report.kept_id === props.current.id ? props.current : props.duplicate;
  const gone = kept === props.current ? props.duplicate : props.current;
  return [
    { item: kept, other: gone, retired: false, name: t("merge.fromKept") },
    { item: gone, other: kept, retired: true, name: t("merge.fromRetired") },
  ];
});
const counts = computed(() => MERGE_COUNTS.filter((c) => props.report[c] > 0));

const ring = (on: boolean) =>
  on ? "shadow-[0_0_0_2px_var(--c-primary)]" : "shadow-card";
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(lang.value, { dateStyle: "medium" });

function choose(key: string, retired: boolean) {
  const others = fromRetired.value.filter((k) => k !== key);
  fromRetired.value = retired ? [...others, key] : others;
}
</script>
