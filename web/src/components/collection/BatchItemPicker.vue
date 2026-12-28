<template>
  <!-- Items d'un ajout groupé (version 1.0, lot 5) : cases, tout ou rien, plage de numéros ; ceux que la collection
       contient déjà sont signalés, et cochés seulement à la main. D'un tome et de son collector, un seul manque (lot 8b). -->
  <div class="flex flex-col gap-3">
    <form
      v-if="ranked"
      class="flex flex-col gap-1"
      data-test="batch-ranks"
      @submit.prevent="applyRanks"
    >
      <label :for="`${uid}-ranks`" class="text-sm font-medium">{{
        t("batch.ranks")
      }}</label>
      <div class="flex gap-2">
        <ElInput
          :id="`${uid}-ranks`"
          v-model="ranks"
          class="min-w-0 flex-1"
          :placeholder="t('batch.ranksExample')"
          :aria-invalid="!!ranksError"
          :aria-describedby="`${uid}-ranks-hint`"
          data-test="batch-ranks-input"
        />
        <ElButton
          native-type="submit"
          class="field-btn"
          data-test="batch-ranks-apply"
          >{{ t("batch.check") }}</ElButton
        >
      </div>
      <small
        :id="`${uid}-ranks-hint`"
        :class="ranksError ? 'text-danger' : 'text-muted'"
        class="text-xs"
        data-test="batch-ranks-hint"
        >{{ ranksError || t("batch.ranksHint") }}</small
      >
    </form>

    <div class="flex flex-wrap items-center gap-2">
      <ElButton data-test="batch-missing" @click="checkMissing()">{{
        t("batch.checkMissing")
      }}</ElButton>
      <ElButton data-test="batch-none" @click="checked = []">{{
        t("batch.uncheckAll")
      }}</ElButton>
      <span
        role="status"
        class="ml-auto text-sm text-muted"
        data-test="batch-count"
        >{{
          t("batch.checked", {
            n: checked.length,
            total: candidates.length,
          })
        }}</span
      >
    </div>

    <fieldset v-for="g in groups" :key="g.typeId">
      <legend
        class="mb-1 w-full font-mono text-[11px] uppercase tracking-wider text-muted"
      >
        <label
          v-if="groups.length > 1"
          class="flex cursor-pointer items-center gap-3 px-3.5 pointer-coarse:min-h-11"
        >
          <input
            type="checkbox"
            class="size-5 accent-primary"
            :checked="g.checked > 0 && g.checked === g.items.length"
            :indeterminate.prop="g.checked > 0 && g.checked < g.items.length"
            data-test="batch-group"
            @change="toggleGroup(g)"
          />
          {{ g.title }} · {{ g.items.length }}
        </label>
        <template v-else>{{ g.title }} · {{ g.items.length }}</template>
      </legend>
      <ul class="overflow-hidden rounded-2xl bg-surface shadow-card">
        <li
          v-for="c in g.items"
          :key="c.id"
          class="border-b border-line last:border-b-0"
        >
          <label
            class="flex min-h-11 cursor-pointer items-center gap-3 px-3.5 py-2"
            data-test="batch-item"
          >
            <input
              v-model="checked"
              type="checkbox"
              :value="c.id"
              class="size-5 shrink-0 accent-primary"
            />
            <span
              v-if="rankText(c)"
              class="shrink-0 font-mono text-xs font-medium text-link"
              >#{{ rankText(c) }}</span
            >
            <span class="flex min-w-0 flex-col">
              <span class="text-[15px] font-semibold break-words">{{
                c.label
              }}</span>
              <span
                v-if="note(c)"
                class="text-xs text-muted"
                data-test="batch-owned"
                >{{ note(c) }}</span
              >
            </span>
          </label>
        </li>
      </ul>
    </fieldset>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import {
  missingPlaces,
  parseRanks,
  rankText,
  type BatchCandidate,
} from "@/lib/batch";
import { typeTitle } from "@/lib/schema";
import { useMetaTypes } from "@/stores/metaTypes";
import type { RelatedCollection } from "@/api/types";

const props = defineProps<{
  candidates: BatchCandidate[];
  /** Lots des candidats dans mes collections. */
  owned: Map<string, RelatedCollection[]>;
  /** Collection qui les recevra. */
  collectionId: string;
}>();
/** Identifiants cochés. */
const checked = defineModel<string[]>({ required: true });

const { t } = useI18n();
const { lang } = useLang();
const metaTypes = useMetaTypes();
const uid = useId();
const ranks = ref("");
const ranksError = ref("");
const ranked = computed(() => props.candidates.some((c) => rankText(c)));

/** Un groupe par type d'item, dans l'ordre des candidats. */
const groups = computed(() => {
  const set = new Set(checked.value);
  const out: {
    typeId: string;
    title: string;
    items: BatchCandidate[];
    checked: number;
  }[] = [];
  for (const c of props.candidates) {
    let g = out.find((x) => x.typeId === c.typeId);
    if (!g) {
      const type = metaTypes.itemTypes.find((it) => it.id === c.typeId);
      g = {
        typeId: c.typeId,
        title: typeTitle(type, lang.value) || "?",
        items: [],
        checked: 0,
      };
      out.push(g);
    }
    g.items.push(c);
    if (set.has(c.id)) g.checked++;
  }
  return out;
});

const lotsHere = (c: BatchCandidate) =>
  (props.owned.get(c.id) ?? []).filter((l) => l.id === props.collectionId);
const isMissing = (c: BatchCandidate) => lotsHere(c).length === 0;

/** « Déjà dans cette collection », ou le nom des autres collections qui le contiennent. */
function note(c: BatchCandidate): string {
  const here = lotsHere(c);
  if (here.length)
    return t(
      "batch.alreadyHere",
      here.reduce((n, l) => n + l.quantity, 0),
    );
  const versions = props.candidates.filter(
    (o) => c.place && o.place === c.place,
  );
  if (versions.some((o) => !isMissing(o))) return t("batch.versionHere");
  const names = new Set((props.owned.get(c.id) ?? []).map((l) => l.name));
  if (names.size) return t("batch.elsewhere", { names: [...names].join(", ") });
  const first = versions[0];
  return first && first !== c
    ? t("batch.versionOf", { label: first.label })
    : "";
}

/** Une version, la première, de chaque place que la collection n'a pas. */
const toCheck = (among: BatchCandidate[]) =>
  missingPlaces(among, (c) => !isMissing(c)).map((versions) => versions[0]!);

/** Coche ce qui manque à la collection, parmi les candidats que `among` retient. */
function checkMissing(among: (c: BatchCandidate) => boolean = () => true) {
  checked.value = toCheck(props.candidates.filter(among)).map((c) => c.id);
}

function applyRanks() {
  const inRanks = parseRanks(ranks.value);
  if (!inRanks) ranksError.value = t("batch.ranksUnreadable");
  else if (!props.candidates.some(inRanks))
    ranksError.value = t("batch.ranksNone");
  else {
    ranksError.value = "";
    checkMissing(inRanks);
  }
}

function toggleGroup(g: { items: BatchCandidate[]; checked: number }) {
  const ids = new Set(g.items.map((c) => c.id));
  const others = checked.value.filter((id) => !ids.has(id));
  const missing = toCheck(g.items);
  // Tout le groupe est déjà dans la collection : la case coche quand même ce qu'elle nomme.
  const wanted = missing.length ? missing : g.items;
  checked.value =
    g.checked >= wanted.length
      ? others
      : [...others, ...wanted.map((c) => c.id)];
}

defineExpose({ checkMissing });
</script>
