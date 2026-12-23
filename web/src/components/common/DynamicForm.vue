<template>
  <!-- Deux colonnes dès que le conteneur le permet (dialogue large), une sinon (mobile). Chaque contrôle porte
       `aria-required`, `aria-invalid` et son message relié (audit U-016). -->
  <div ref="root" class="@container">
    <div class="grid grid-cols-1 gap-x-4 gap-y-4.5 @md:grid-cols-2">
      <div
        v-for="field in fields"
        :key="field.name"
        class="flex min-w-0 flex-col gap-1.5"
        :class="{ '@md:col-span-2': isWideField(field) }"
        :data-field="field.name"
      >
        <label
          :id="`${uid}-${field.name}-label`"
          :for="`${uid}-${field.name}`"
          class="text-[13px] font-bold text-ink"
        >
          {{ field.label }}
          <span v-if="field.required" class="text-danger" aria-hidden="true"
            >*</span
          >
        </label>

        <!-- String (texte, url, date) ; pavé numérique pour un motif en chiffres seuls (audit U-054) -->
        <ElInput
          v-if="field.type === 'string' && !field.enum"
          :id="`${uid}-${field.name}`"
          v-control-aria="aria(field)"
          :model-value="getString(field.name)"
          :type="inputType(field)"
          :inputmode="field.numeric ? 'numeric' : undefined"
          :placeholder="field.label"
          :class="{ 'is-error': !!errors[field.name] }"
          @update:model-value="update(field.name, $event)"
          @blur="touch(field.name)"
        >
          <!-- Identifiant (x-identifier) : code-barres lu par la caméra (lot M2) -->
          <template v-if="field.identifier" #append>
            <ScanButton @detected="(code) => update(field.name, code)" />
          </template>
        </ElInput>

        <!-- Enum (tableau d'enum : choix multiples, ex. rôles) -->
        <ElSelect
          v-else-if="field.enum"
          :id="`${uid}-${field.name}`"
          v-control-aria="aria(field)"
          :model-value="enumValue(field)"
          :multiple="field.multiple"
          :placeholder="t('schema.form.choose')"
          clearable
          :class="{ 'is-error': !!errors[field.name] }"
          @update:model-value="updateEnum(field, $event)"
          @blur="touch(field.name)"
        >
          <ElOption
            v-for="opt in field.enum"
            :key="opt"
            :label="enumLabel(schema, field.name, opt, lang)"
            :value="opt"
          />
        </ElSelect>

        <!-- Integer / Number with slider (when min & max defined). Sans valeur : « — » et curseur atténué,
             la borne basse n'est pas une valeur ; « Effacer » vide un champ facultatif (audit U-020). -->
        <div
          v-else-if="
            (field.type === 'integer' || field.type === 'number') &&
            field.minimum != null &&
            field.maximum != null
          "
          class="flex items-center gap-3"
        >
          <ElSlider
            :model-value="getNumber(field.name) ?? field.minimum"
            :min="field.minimum"
            :max="field.maximum"
            :step="field.type === 'integer' ? 1 : 0.01"
            class="flex-1"
            :class="{ 'opacity-50': getNumber(field.name) === undefined }"
            :aria-label="field.label"
            :format-value-text="(v: number) => sliderText(field.name, v)"
            @update:model-value="update(field.name, $event)"
            @click="rateMinimum(field)"
            @keydown.home="rateMinimum(field)"
          />
          <output
            :id="`${uid}-${field.name}`"
            class="text-sm font-mono w-12 text-right"
            >{{ getNumber(field.name) ?? "—" }}</output
          >
          <ElButton
            v-if="!field.required && getNumber(field.name) !== undefined"
            text
            size="small"
            :aria-label="t('schema.form.clearField', { field: field.label })"
            :data-test="`clear-${field.name}`"
            @click="update(field.name, undefined)"
            >{{ t("schema.form.clear") }}</ElButton
          >
        </div>

        <!-- Integer / Number (no slider) -->
        <ElInputNumber
          v-else-if="field.type === 'integer' || field.type === 'number'"
          :id="`${uid}-${field.name}`"
          v-control-aria="aria(field)"
          :model-value="getNumber(field.name)"
          :min="field.minimum"
          :max="field.maximum"
          :precision="field.type === 'integer' ? 0 : undefined"
          class="w-full! font-mono"
          :class="{ 'is-error': !!errors[field.name] }"
          @update:model-value="update(field.name, $event ?? undefined)"
          @blur="touch(field.name)"
        />

        <!-- Boolean -->
        <ElCheckbox
          v-else-if="field.type === 'boolean'"
          :id="`${uid}-${field.name}`"
          :model-value="!!model[field.name]"
          @update:model-value="update(field.name, $event)"
        />

        <!-- Texte multilingue : onglets par langue -->
        <I18nTextField
          v-else-if="field.widget === 'i18n-text'"
          :id="`${uid}-${field.name}`"
          :label="field.label"
          :model-value="model[field.name]"
          :describedby="aria(field)['aria-describedby']"
          :publisher-field="field.publisherField?.label"
          @update:model-value="update(field.name, $event)"
          @blur="touch(field.name)"
          @to-publisher="(l, text) => toPublisher(field, l, text)"
        />

        <!-- Image gallery widget -->
        <ImageGalleryField
          v-else-if="field.widget === 'image-gallery'"
          :id="`${uid}-${field.name}`"
          :categories="field.imageCategories ?? []"
          :model-value="galleryValue(field.name)"
          @update:model-value="update(field.name, $event)"
          @busy="setBusy(field.name, $event)"
        />

        <!-- Liens (x-widget: links) : libellé + adresse par ligne -->
        <LinksField
          v-else-if="field.widget === 'links'"
          :id="`${uid}-${field.name}`"
          :labelledby="`${uid}-${field.name}-label`"
          :model-value="model[field.name]"
          @update:model-value="update(field.name, $event)"
          @blur="touch(field.name)"
        />

        <!-- Repli : objet ou liste en JSON, avec un exemple tiré du schéma (audit U-053) -->
        <ElInput
          v-else
          :id="`${uid}-${field.name}`"
          v-control-aria="aria(field)"
          type="textarea"
          :model-value="jsonText(field.name)"
          :rows="3"
          class="font-mono text-xs"
          :class="{ 'is-error': !!errors[field.name] }"
          @update:model-value="updateJson(field.name, String($event ?? ''))"
          @blur="blurJson(field.name)"
        />
        <small
          v-if="field.example || field.thirdParty"
          :id="`${uid}-${field.name}-hint`"
          class="text-xs text-muted"
        >
          <template v-if="field.example">
            {{ t("schema.form.example") }}
            <code class="font-mono break-all">{{ field.example }}</code>
          </template>
          <!-- Texte d'un tiers (x-third-party, lot M6) -->
          <template v-else>{{ t("schema.form.thirdParty") }}</template>
        </small>

        <!-- Message d'erreur, relié au contrôle par aria-describedby -->
        <small
          v-if="errors[field.name]"
          :id="`${uid}-${field.name}-error`"
          class="text-xs text-danger"
          role="alert"
          >{{ errors[field.name] }}</small
        >
      </div>

      <div v-if="fields.length === 0" class="text-sm italic text-muted">
        {{ t("schema.form.noAttributes") }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useSchemaValidation } from "@/composables/useSchemaValidation";
import { useI18n } from "vue-i18n";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { enumLabel } from "@/lib/schema";
import { appendText } from "@/lib/ocr";
import { formFields, isWideField, type SchemaField } from "@/lib/formFields";
import { vControlAria, type ControlAria } from "@/lib/controlAria";
import ImageGalleryField from "./ImageGalleryField.vue";
import LinksField from "./LinksField.vue";
import I18nTextField from "./I18nTextField.vue";
import ScanButton from "./ScanButton.vue";

const props = defineProps<{
  schema: Record<string, unknown>;
  modelValue: Record<string, unknown>;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: Record<string, unknown>];
  /** Une image s'envoie (galerie) : le parent n'enregistre pas sans elle (audit U-017). */
  busy: [value: boolean];
}>();

// Préfixe unique des ids (plusieurs formulaires peuvent coexister dans une page).
const uid = useId();
const { lang } = useLang();
const { t } = useI18n();
const { notifyWarning } = useNotify();
const model = computed(() => props.modelValue);
const root = ref<HTMLElement | null>(null);

const fields = computed(() => formFields(props.schema, lang.value));

/** Requis, en erreur, message et exemple reliés : ce que le contrôle annonce (audit U-016). */
function aria(field: SchemaField): ControlAria {
  const error = !!errors[field.name];
  const described = [
    error && `${uid}-${field.name}-error`,
    (field.example || field.thirdParty) && `${uid}-${field.name}-hint`,
  ].filter(Boolean);
  return {
    "aria-required": field.required ? "true" : undefined,
    "aria-invalid": error ? "true" : undefined,
    "aria-describedby": described.join(" ") || undefined,
  };
}

function enumValue(field: SchemaField): string | string[] | undefined {
  const v = model.value[field.name];
  if (field.multiple) return Array.isArray(v) ? (v as string[]) : [];
  return (v as string | undefined) ?? undefined;
}

// Un tableau vidé redevient « absent » : `required` le signale, l'API ne reçoit pas [].
function updateEnum(field: SchemaField, value: unknown) {
  if (field.multiple && Array.isArray(value) && value.length === 0) {
    update(field.name, undefined);
    return;
  }
  update(field.name, value === "" ? undefined : value);
}

function getString(name: string): string {
  return (model.value[name] as string) ?? "";
}

// Type HTML de l'input texte selon `format` (uri → url, date → date).
function inputType(field: SchemaField): string {
  if (field.format === "uri") return "url";
  if (field.format === "date") return "date";
  return "text";
}

function getNumber(name: string): number | undefined {
  const v = model.value[name];
  return typeof v === "number" ? v : undefined;
}

/** Curseur vide choisi à sa borne basse : il y est déjà et n'émet rien, or 0 est une note. */
async function rateMinimum(field: SchemaField) {
  await nextTick();
  if (getNumber(field.name) === undefined) update(field.name, field.minimum);
}

/** Valeur lue par un lecteur d'écran : « Non renseigné » plutôt que la borne basse. */
function sliderText(name: string, v: number): string {
  return getNumber(name) === undefined ? t("schema.form.noValue") : String(v);
}

function galleryValue(name: string): Record<string, unknown> | undefined {
  const v = model.value[name];
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
}

function update(name: string, value: unknown) {
  emit("update:modelValue", { ...model.value, [name]: value });
  changed(name, value);
}

// Texte lu mis dans le champ réservé au texte d'un éditeur (lot M6), à la suite de ce qu'il contient.
function toPublisher(field: SchemaField, l: string, text: string) {
  const target = field.publisherField!.name;
  const value = (model.value[target] ?? {}) as Record<string, string>;
  update(target, { ...value, [l]: appendText(value[l], text) });
}

// Champ JSON : la saisie est gardée telle quelle ; une valeur valide est transmise, une
// invalide est signalée (« JSON invalide », avec sa position) sans écraser la valeur précédente.
// Sans valeur, le champ est vide (il montrait `""`).
function jsonText(name: string): string {
  const value = model.value[name];
  return (
    drafts[name] ?? (value === undefined ? "" : JSON.stringify(value, null, 2))
  );
}

function updateJson(name: string, raw: string) {
  drafts[name] = raw;
  try {
    update(name, raw.trim() === "" ? undefined : JSON.parse(raw));
  } catch {
    check(name, model.value[name]);
  }
}

function blurJson(name: string) {
  touch(name);
  try {
    JSON.parse(drafts[name] ?? "null");
    delete drafts[name]; // valide : réaffichée mise en forme
  } catch {
    // invalide : la saisie reste affichée avec son erreur
  }
}

// ── Validation (useSchemaValidation) ────────────────────────────────
const {
  errors,
  drafts,
  touch,
  changed,
  check,
  validate: validateFields,
  setErrors,
  clearErrors,
} = useSchemaValidation(
  computed(() => props.schema ?? {}),
  model,
);

// ── Envois d'images en cours ─────────────────────────────────────────
const busyFields = ref<string[]>([]);
const busy = computed(() => busyFields.value.length > 0);
function setBusy(name: string, on: boolean) {
  busyFields.value = busyFields.value.filter((n) => n !== name);
  if (on) busyFields.value.push(name);
}
watch(busy, (on) => emit("busy", on));

/** Tous les champs, avant l'envoi (requis, motifs, longueurs, bornes, JSON…) ; jamais pendant un envoi d'image. */
function validate(): boolean {
  if (busy.value) {
    notifyWarning(t("schema.gallery.uploadPending"));
    return false;
  }
  const ok = validateFields(fields.value.map((f) => f.name));
  if (!ok) void focusFirstError();
  return ok;
}

const FOCUSABLE =
  'input:not([type="file"]):not([type="hidden"]), textarea, [role="slider"], button';

/**
 * Focus sur le premier champ en erreur, dans l'ordre du formulaire (audit U-016) : le message est hors de vue au bas
 * d'une feuille. `validate()` l'appelle ; un parent l'appelle après `setErrors` (erreurs renvoyées par l'API).
 */
async function focusFirstError() {
  await nextTick();
  const field = fields.value.find((f) => errors[f.name]);
  if (!field) return;
  const own = document.getElementById(`${uid}-${field.name}`);
  const box = [
    ...(root.value?.querySelectorAll<HTMLElement>("[data-field]") ?? []),
  ].find((el) => el.dataset.field === field.name);
  const target = own?.matches(FOCUSABLE)
    ? own
    : box?.querySelector<HTMLElement>(FOCUSABLE);
  target?.focus();
}

defineExpose({ validate, setErrors, clearErrors, focusFirstError, busy });
</script>
