<template>
  <!-- Texte multilingue (x-widget: i18n-text) : onglets par langue (● renseignée, ○ vide), une zone visible ;
       « Lire un texte » remplit la langue de l'onglet depuis une photo (lot M6). -->
  <div
    :id="id"
    class="flex flex-col gap-2"
    role="group"
    :aria-labelledby="`${id}-label`"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        :aria-label="t('schema.form.languages')"
        class="flex gap-1 self-start rounded-lg bg-soft p-0.75 pointer-coarse:gap-2"
      >
        <button
          v-for="l in LANGS"
          :id="`${id}-tab-${l}`"
          :key="l"
          type="button"
          role="tab"
          :aria-selected="shown === l"
          :aria-controls="`${id}-panel-${l}`"
          class="h-7 rounded-md px-2.5 font-mono text-[11px] font-medium uppercase pointer-coarse:h-11 pointer-coarse:px-3.5"
          :class="
            shown === l ? 'bg-surface text-ink shadow-control' : 'text-muted'
          "
          @click="active = l"
        >
          <span aria-hidden="true">{{ text(l) ? "●" : "○" }}</span> {{ l }}
          <span class="sr-only">{{
            text(l) ? t("schema.form.langFilled") : t("schema.form.langEmpty")
          }}</span>
        </button>
      </div>
      <TextScanButton
        :label="label"
        :lang="shown"
        :current="text(shown)"
        :publisher-field="publisherField"
        @insert="
          (read, mode) =>
            set(shown, mode === 'append' ? appendText(text(shown), read) : read)
        "
        @to-publisher="(read) => emit('to-publisher', shown, read)"
      />
    </div>
    <div
      v-for="l in LANGS"
      v-show="shown === l"
      :id="`${id}-panel-${l}`"
      :key="l"
      role="tabpanel"
      :aria-labelledby="`${id}-tab-${l}`"
    >
      <label :for="`${id}-${l}`" class="sr-only">{{
        `${label} (${l.toUpperCase()})`
      }}</label>
      <ElInput
        :id="`${id}-${l}`"
        v-control-aria="{ 'aria-describedby': describedby }"
        type="textarea"
        :model-value="text(l)"
        :autosize="{ minRows: 2, maxRows: 8 }"
        :placeholder="`${label} (${l.toUpperCase()})`"
        @update:model-value="set(l, String($event ?? ''))"
        @blur="emit('blur')"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { isLang, type Lang } from "@/i18n/langs";
import { vControlAria } from "@/lib/controlAria";
import { appendText } from "@/lib/ocr";
import { LANGS } from "@/lib/schema";
import TextScanButton from "./TextScanButton.vue";

const props = defineProps<{
  modelValue: unknown;
  id: string;
  label: string;
  /** Message d'erreur, exemple ou mention (texte d'un tiers) reliés à chaque zone de saisie. */
  describedby?: string;
  /** Champ du type réservé au texte d'un éditeur (`x-third-party`), rappelé par la lecture de texte. */
  publisherField?: string | null;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: Record<string, string> | undefined];
  blur: [];
  /** Texte lu à mettre dans le champ réservé au texte d'un éditeur, dans la langue de l'onglet. */
  "to-publisher": [lang: Lang, text: string];
}>();
const { t } = useI18n();
const { lang } = useLang();

// Une langue affichée à la fois, la langue courante d'abord.
const active = ref<Lang | null>(null);
const shown = computed<Lang>(
  () => active.value ?? (isLang(lang.value) ? lang.value : LANGS[0]),
);

function value(): Record<string, string> {
  const v = props.modelValue;
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, string>)
    : {};
}

function text(l: string): string {
  return value()[l] ?? "";
}

// Une langue vidée est retirée, un texte sans aucune langue redevient absent : `required` et « au moins un de ces
// champs » les voient vides, comme le serveur.
function set(l: string, v: string) {
  const next = Object.fromEntries(
    Object.entries({ ...value(), [l]: v }).filter(([, text]) => text),
  );
  emit("update:modelValue", Object.keys(next).length ? next : undefined);
}
</script>
