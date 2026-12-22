<template>
  <!--
    Lecture d'un texte imprimé (lot M6, docs/phases/mobile.md) : photo par la caméra de l'application ou image
    choisie, zone cadrée (ImageCropDialog en cadre libre, « Redresser » à la demande), lecture dans le navigateur
    (lib/ocr : zone corrigée puis brute, la plus confiante proposée), texte relu puis inséré dans le champ. La photo
    ne quitte pas l'appareil. Le lecteur se prépare dès l'ouverture et s'arrête à la fermeture (mémoire du téléphone).
  -->
  <ElDialog
    v-model="visible"
    :title="t('common.textScan.title', { field: label })"
    width="36rem"
    class="text-scan-dialog"
    append-to-body
    :before-close="guard.beforeClose"
    @open="prepare"
    @close="abandon"
    @closed="teardown"
  >
    <div v-if="step === 'source'" class="flex flex-col gap-3">
      <p class="text-sm text-muted">{{ t("common.textScan.intro") }}</p>
      <div class="flex flex-wrap gap-2">
        <ElButton
          type="primary"
          data-test="text-scan-camera"
          @click="openCamera"
        >
          <i class="pi pi-camera mr-2" aria-hidden="true"></i>
          {{ t("common.textScan.takePhoto") }}
        </ElButton>
        <input
          ref="fileInput"
          type="file"
          accept="image/*"
          class="hidden"
          :aria-label="t('common.textScan.chooseImage')"
          data-test="text-scan-input"
          @change="onFile"
        />
        <ElButton data-test="text-scan-file" @click="fileInput?.click()">
          <i class="pi pi-image mr-2" aria-hidden="true"></i>
          {{ t("common.textScan.chooseImage") }}
        </ElButton>
      </div>
    </div>

    <div
      v-else-if="step === 'reading'"
      class="flex flex-col items-center gap-3 py-6"
      data-test="text-scan-reading"
    >
      <AppSpinner />
      <p class="text-sm">{{ status }}</p>
      <ElProgress
        :percentage="percent"
        :show-text="false"
        class="w-full"
        :aria-label="status"
      />
    </div>

    <div v-else-if="step === 'error'" class="flex flex-col gap-3">
      <ElAlert
        type="error"
        :closable="false"
        show-icon
        :title="t('common.textScan.failed')"
        data-test="text-scan-error"
      />
    </div>

    <TextScanResult
      v-else
      v-model:texts="texts"
      v-model:shown="shown"
      :lang="lang"
      :publisher-field="publisherField"
      @other-photo="step = 'source'"
      @to-publisher="toPublisher"
    />

    <template #footer>
      <ElButton text @click="guard.close">{{ t("common.cancel") }}</ElButton>
      <template v-if="step === 'result'">
        <ElButton
          v-if="current"
          :disabled="!text"
          data-test="text-scan-append"
          @click="insert('append')"
          >{{ t("common.textScan.append") }}</ElButton
        >
        <ElButton
          type="primary"
          :disabled="!text"
          data-test="text-scan-replace"
          @click="insert('replace')"
          >{{
            current ? t("common.textScan.replace") : t("common.textScan.insert")
          }}</ElButton
        >
      </template>
      <ElButton
        v-else-if="step === 'error' && lastZone"
        type="primary"
        data-test="text-scan-retry"
        @click="read(lastZone)"
        >{{ t("common.textScan.retry") }}</ElButton
      >
    </template>
  </ElDialog>

  <CameraCaptureDialog
    v-if="cameraOpened"
    v-model:visible="cameraVisible"
    :category="label"
    :hint="t('common.textScan.cameraHint')"
    @done="toCrop"
  />
  <ImageCropDialog
    v-if="cropFile"
    v-model:visible="cropVisible"
    :file="cropFile"
    :category="null"
    :label="label"
    :reason="t('common.textScan.cropReason')"
    @done="read"
  />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useAnnounce } from "@/composables/useAnnounce";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useNotify } from "@/composables/useNotify";
import type { Lang } from "@/i18n/langs";
import {
  chooseReading,
  correctedZone,
  createTextReader,
  type TextReader,
} from "@/lib/ocr";
import AppSpinner from "./AppSpinner.vue";
import TextScanResult from "./TextScanResult.vue";

// Caméra et recadrage (cropperjs) chargés à la première ouverture, comme dans ImageGalleryField.
const CameraCaptureDialog = defineAsyncComponent(
  () => import("./CameraCaptureDialog.vue"),
);
const ImageCropDialog = defineAsyncComponent(
  () => import("./ImageCropDialog.vue"),
);

const props = defineProps<{
  /** Libellé du champ visé. */
  label: string;
  /** Langue de l'onglet du champ : elle choisit le modèle de lecture. */
  lang: Lang;
  /** Texte déjà saisi dans cette langue : « Remplacer » ou « Ajouter à la suite ». */
  current?: string;
  /** Champ du type réservé au texte d'un éditeur (`x-third-party`), quand ce n'est pas celui-ci. */
  publisherField?: string | null;
}>();
const emit = defineEmits<{
  insert: [text: string, mode: "replace" | "append"];
  "to-publisher": [text: string];
}>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { announce } = useAnnounce();
const { notifyError } = useNotify();

type Step = "source" | "reading" | "result" | "error";
const step = ref<Step>("source");
/** Les deux lectures, la proposée d'abord, chacune modifiable. */
const texts = ref<[string, string]>(["", ""]);
const shown = ref<0 | 1>(0);
const text = computed(() => texts.value[shown.value].trim());

const fileInput = ref<HTMLInputElement | null>(null);
const cameraOpened = ref(false);
const cameraVisible = ref(false);
const cropFile = ref<File | null>(null);
const cropVisible = ref(false);
const lastZone = ref<File | null>(null);

// Avancement : chargement des fichiers, puis deux lectures.
const phase = ref<"loading" | "reading">("loading");
const pass = ref(1);
const progress = ref(0);
const status = computed(() =>
  phase.value === "loading"
    ? t("common.textScan.loading")
    : t("common.textScan.reading", { n: pass.value }),
);
const percent = computed(() =>
  Math.round(
    phase.value === "loading"
      ? progress.value * 100
      : ((pass.value - 1 + progress.value) / 2) * 100,
  ),
);

let reader: Promise<TextReader> | null = null;
/** Numéro de la lecture en cours : un résultat arrivé après une fermeture ou une autre lecture est ignoré. */
let run = 0;

const guard = useCloseGuard(
  () => step.value === "result" && texts.value.some((s) => s.trim() !== ""),
  () => (visible.value = false),
  () => t("common.textScan.closeGuard"),
);

function readerFor(): Promise<TextReader> {
  if (!reader) {
    const created = createTextReader(props.lang, (p, value) => {
      if (p !== phase.value) {
        phase.value = p;
        announce(status.value);
      }
      progress.value = value;
    });
    created.catch(() => {
      if (reader === created) reader = null; // un échec se retente à la lecture suivante
    });
    reader = created;
  }
  return reader;
}

/** Ouverture : le lecteur se charge pendant la prise de vue. */
function prepare() {
  step.value = "source";
  void readerFor().catch(() => {});
}

/** Début de la fermeture : une lecture en cours sera ignorée, sans attendre la fin du fondu. */
function abandon() {
  run++;
}

async function teardown() {
  abandon();
  const closing = reader;
  reader = null;
  step.value = "source";
  texts.value = ["", ""];
  lastZone.value = null;
  if (closing) await closing.then((r) => r.terminate()).catch(() => {});
}

// Page quittée dialogue ouvert : pas de `closed`, le lecteur s'arrête quand même (audit Q-033). Après une
// fermeture, `teardown` n'a plus de lecteur à arrêter.
onBeforeUnmount(() => void teardown());

function openCamera() {
  cameraOpened.value = true;
  cameraVisible.value = true;
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) toCrop(file);
}

function toCrop(file: File) {
  cropFile.value = file;
  cropVisible.value = true;
}

async function read(zone: File) {
  const current = ++run;
  lastZone.value = zone;
  step.value = "reading";
  phase.value = "loading";
  pass.value = 1;
  progress.value = 0;
  announce(status.value);
  try {
    const r = await readerFor();
    const corrected = await r.read(await correctedZone(zone));
    if (current !== run) return;
    pass.value = 2;
    progress.value = 0;
    announce(status.value);
    const raw = await r.read(zone);
    if (current !== run) return;
    const { chosen, other } = chooseReading(corrected, raw);
    texts.value = [chosen.text, other.text];
    shown.value = 0;
    step.value = "result";
    announce(t(chosen.text ? "common.textScan.done" : "common.textScan.empty"));
  } catch (e) {
    if (current !== run) return;
    step.value = "error";
    notifyError(e, t("common.textScan.failed"));
  }
}

function insert(mode: "replace" | "append") {
  emit("insert", text.value, mode);
  visible.value = false;
}

function toPublisher() {
  emit("to-publisher", text.value);
  visible.value = false;
}
</script>
