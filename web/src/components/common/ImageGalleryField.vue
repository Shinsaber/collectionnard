<template>
  <div class="flex flex-col gap-4">
    <div v-for="cat in categories" :key="cat.name" class="flex flex-col gap-2">
      <span class="font-mono text-[11px] uppercase tracking-wider text-muted"
        >{{ label(cat) }} · {{ urlsOf(cat.name).length }}</span
      >
      <div class="flex flex-wrap gap-3">
        <GalleryImageTile
          v-for="(url, imgIdx) in urlsOf(cat.name)"
          :key="imgIdx"
          :url="url"
          :index="imgIdx"
          :category="label(cat)"
          :ratio="cat.ratio"
          :is-default="defaultUrl === url"
          :busy="uploading[cat.name] ?? false"
          @set-default="setDefault(url)"
          @remove="removeImage(cat, imgIdx)"
          @recrop="recrop(cat, url)"
        />

        <!-- Vignette d'attente : l'envoi se voit et s'annonce (audit U-017). -->
        <span
          v-if="uploading[cat.name]"
          role="status"
          class="flex w-20 flex-col items-center justify-center gap-1 rounded-lg bg-soft text-center text-xs text-muted"
          :style="{ aspectRatio: cat.ratio || '1/1' }"
        >
          <i class="pi pi-spin pi-spinner text-base" aria-hidden="true"></i>
          {{ t("schema.gallery.uploading") }}
        </span>
        <!-- Envoi en échec : le fichier préparé (photo redressée et recadrée comprise) est gardé, « Réessayer » le
             renvoie tel quel (audit U-018). -->
        <button
          v-else-if="failed[cat.name]"
          type="button"
          class="flex w-20 flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-dashed border-danger text-center text-xs font-semibold text-danger"
          :style="{ aspectRatio: cat.ratio || '1/1' }"
          :aria-label="t('schema.gallery.retryN', { category: label(cat) })"
          data-test="gallery-retry"
          @click="send(cat, failed[cat.name]!)"
        >
          <i class="pi pi-refresh text-base" aria-hidden="true"></i>
          {{ t("schema.gallery.retry") }}
        </button>

        <!-- Ajout depuis un fichier ou la galerie du téléphone : `image/*` pour qu'Android propose
             ses photos et non le seul gestionnaire de fichiers ; un format non accepté par le
             serveur (HEIC…) mais décodable ici est converti par le recadrage. -->
        <input
          :ref="(el) => setInput(cat.name, 'file', el)"
          type="file"
          accept="image/*"
          class="hidden"
          :aria-label="t('schema.gallery.file', { category: label(cat) })"
          @change="onFile(cat, $event)"
        />
        <button
          type="button"
          class="flex w-20 flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-dashed border-(--el-border-color) text-xs font-semibold text-link disabled:opacity-60"
          :style="{ aspectRatio: cat.ratio || '1/1' }"
          :disabled="uploading[cat.name] ?? false"
          @click="inputs[`${cat.name}/file`]?.click()"
        >
          <i class="pi pi-plus text-base" aria-hidden="true"></i>
          {{ t("common.add") }}
        </button>

        <!-- Photo (lot M1, écrans tactiles) : caméra dans l'application (CameraCaptureDialog), ou
             l'appareil du téléphone quand getUserMedia manque ; puis redressement et recadrage. -->
        <template v-if="coarsePointer">
          <input
            :ref="(el) => setInput(cat.name, 'camera', el)"
            type="file"
            accept="image/*"
            capture="environment"
            class="hidden"
            :aria-label="
              t('schema.gallery.photoLabel', { category: label(cat) })
            "
            @change="onNativePhoto(cat, $event)"
          />
          <button
            type="button"
            class="flex w-20 flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-dashed border-(--el-border-color) text-xs font-semibold text-link disabled:opacity-60"
            :style="{ aspectRatio: cat.ratio || '1/1' }"
            :disabled="uploading[cat.name] ?? false"
            data-test="gallery-photo"
            @click="openCamera(cat)"
          >
            <i class="pi pi-camera text-base" aria-hidden="true"></i>
            {{ t("schema.gallery.photo") }}
          </button>
        </template>
      </div>
    </div>

    <!-- Recadrer chaque fichier choisi (ordinateur surtout : la photo passe déjà par le
         recadrage). Choix mémorisé dans le navigateur. -->
    <label class="flex items-center gap-2 text-sm text-muted">
      <ElSwitch v-model="cropBeforeUpload" data-test="gallery-crop-toggle" />
      {{ t("schema.gallery.cropBeforeUpload") }}
    </label>

    <CameraCaptureDialog
      v-if="cameraCategory"
      v-model:visible="cameraVisible"
      :category="label(cameraCategory)"
      @done="(file) => openCrop(cameraCategory!, file, undefined, true)"
    />
    <!-- Chargé (cropperjs, redressement) à la première ouverture seulement, comme la caméra :
         chaque formulaire à galerie téléchargeait ce chunk pour rien. -->
    <ImageCropDialog
      v-if="cropCategory"
      v-model:visible="cropVisible"
      :file="cropFile"
      :category="cropCategory"
      :reason="cropReason"
      :straighten="cropStraighten"
      @done="onCropped"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from "vue";
import { uploadApi } from "@/api/client";
import { useI18n } from "vue-i18n";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLang } from "@/composables/useLang";
import {
  COARSE_POINTER_QUERY,
  useMediaQuery,
} from "@/composables/useMediaQuery";
import { useImageVerdict } from "@/composables/useImageVerdict";
import { categoryLabel, type ImageCategory } from "@/lib/schema";
import { imageSize, UPLOAD_TYPES } from "@/lib/images";
import GalleryImageTile from "./GalleryImageTile.vue";
// cropperjs et la caméra ne sont chargés qu'au premier usage (hors du paquet de DynamicForm).
const ImageCropDialog = defineAsyncComponent(
  () => import("./ImageCropDialog.vue"),
);
const CameraCaptureDialog = defineAsyncComponent(
  () => import("./CameraCaptureDialog.vue"),
);

// Widget `x-widget: image-gallery` : un tableau d'URLs par catégorie (`x-image-categories`,
// affichée par son libellé : `label`, audit C-021) et une `default_image`. Les erreurs d'upload
// (type refusé, 413 au-delà de MAX_UPLOAD_SIZE…) sont notifiées. Une photo passe toujours par le
// recadrage ; un fichier hors format (catégorie `strict`) y est envoyé au lieu d'être refusé.
// `busy` : un envoi est en cours, le formulaire ne s'enregistre pas sans l'image (audit U-017).
const props = defineProps<{
  categories: ImageCategory[];
  modelValue: Record<string, unknown> | null | undefined;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: Record<string, unknown>];
  busy: [value: boolean];
}>();

const { notifyError, notifyWarning } = useNotify();
const { confirm } = useConfirmDialog();
const { lang } = useLang();
const { t } = useI18n();
const { verdictOf } = useImageVerdict();
const label = (cat: ImageCategory) => categoryLabel(cat, lang.value);
const coarsePointer = useMediaQuery(COARSE_POINTER_QUERY);

const data = computed(() => props.modelValue ?? {});
const defaultUrl = computed(() => (data.value.default_image as string) ?? "");
const uploading = reactive<Record<string, boolean>>({});
/** Dernier fichier préparé dont l'envoi a échoué, par catégorie (audit U-018). */
const failed = reactive<Record<string, File>>({});
watch(
  () => Object.values(uploading).some(Boolean),
  (busy) => emit("busy", busy),
);
const inputs = ref<Record<string, HTMLInputElement | null>>({});

function setInput(cat: string, kind: "file" | "camera", el: unknown) {
  inputs.value[`${cat}/${kind}`] = el as HTMLInputElement | null;
}

function urlsOf(cat: string): string[] {
  return (data.value[cat] as string[]) ?? [];
}

function setDefault(url: string) {
  emit("update:modelValue", { ...data.value, default_image: url });
}

/** Suppression confirmée (décision 6 de l'audit d'ergonomie) : un toucher manqué ne perd plus une image. */
async function removeImage(cat: ImageCategory, imgIdx: number) {
  const ok = await confirm({
    message: t("schema.gallery.removeConfirm", {
      n: imgIdx + 1,
      category: label(cat),
    }),
    confirmText: t("common.delete"),
    danger: true,
  });
  if (!ok) return;
  const next = { ...data.value };
  const arr = [...urlsOf(cat.name)];
  const [removed] = arr.splice(imgIdx, 1);
  next[cat.name] = arr;
  if (next.default_image === removed) next.default_image = "";
  emit("update:modelValue", next);
}

// ── Recadrage volontaire (ordinateur) ────────────────────────────────
const CROP_KEY = "colec-crop-before-upload";
function readCropChoice(): boolean {
  try {
    return localStorage.getItem(CROP_KEY) === "1";
  } catch {
    return false;
  }
}
/** « Recadrer avant l'envoi » : chaque fichier choisi passe par le recadrage. */
const cropBeforeUpload = ref(readCropChoice());
watch(cropBeforeUpload, (on) => {
  try {
    localStorage.setItem(CROP_KEY, on ? "1" : "0");
  } catch {
    /* stockage indisponible : le choix vaut pour la page */
  }
});

/** Recadre de nouveau une image de la galerie ; le résultat est ajouté comme une nouvelle image. */
async function recrop(cat: ImageCategory, url: string) {
  uploading[cat.name] = true;
  try {
    openCrop(cat, await uploadApi.file(url));
  } catch (e) {
    notifyError(e, t("schema.gallery.recropFailed"));
  } finally {
    uploading[cat.name] = false;
  }
}

// ── Prise de vue ─────────────────────────────────────────────────────
const cameraVisible = ref(false);
const cameraCategory = ref<ImageCategory | null>(null);

/** Caméra dans l'application si le navigateur l'offre, sinon l'appareil du téléphone. */
function openCamera(cat: ImageCategory) {
  if (typeof navigator.mediaDevices?.getUserMedia === "function") {
    cameraCategory.value = cat;
    cameraVisible.value = true;
  } else {
    inputs.value[`${cat.name}/camera`]?.click();
  }
}

function onNativePhoto(cat: ImageCategory, event: Event) {
  const file = takeFile(event);
  if (file) openCrop(cat, file, undefined, true);
}

// ── Recadrage ────────────────────────────────────────────────────────
const cropVisible = ref(false);
const cropFile = ref<File | null>(null);
const cropCategory = ref<ImageCategory | null>(null);
const cropReason = ref<string>();
/** Photo prise à l'instant : commencer par redresser la perspective (lot M4). */
const cropStraighten = ref(false);

function openCrop(
  cat: ImageCategory,
  file: File,
  reason?: string,
  straighten = false,
) {
  cropStraighten.value = straighten;
  cropFile.value = file;
  cropCategory.value = cat;
  cropReason.value = reason;
  cropVisible.value = true;
}

async function onCropped(file: File) {
  const cat = cropCategory.value;
  if (!cat) return;
  // Le cadre impose le ratio ; la taille minimale, elle, peut encore manquer.
  const size = await imageSize(file);
  const verdict = size ? verdictOf(cat, size) : undefined;
  if (verdict?.block) {
    notifyError(new Error(verdict.details), t("schema.gallery.refused"));
    return;
  }
  if (verdict?.details)
    notifyWarning(t("schema.gallery.warned", { details: verdict.details }));
  await send(cat, file);
}

// ── Envoi ────────────────────────────────────────────────────────────
function takeFile(event: Event): File | undefined {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  return file;
}

async function onFile(cat: ImageCategory, event: Event) {
  const file = takeFile(event);
  if (!file) return;
  if (!UPLOAD_TYPES.has(file.type)) {
    openCrop(
      cat,
      file,
      t("schema.gallery.convertOffer", { type: file.type || "?" }),
    );
    return;
  }
  const size = await imageSize(file);
  const verdict = size ? verdictOf(cat, size) : undefined;
  if (verdict?.block) {
    openCrop(
      cat,
      file,
      t("schema.gallery.cropOffer", { details: verdict.details }),
    );
    return;
  }
  if (cropBeforeUpload.value) {
    openCrop(cat, file); // contrôles refaits sur le résultat (onCropped)
    return;
  }
  if (verdict?.details)
    notifyWarning(t("schema.gallery.warned", { details: verdict.details }));
  await send(cat, file);
}

async function send(cat: ImageCategory, file: File) {
  uploading[cat.name] = true;
  try {
    const resp = await uploadApi.upload(file);
    const next = {
      ...data.value,
      [cat.name]: [...urlsOf(cat.name), resp.url],
    };
    if (!next.default_image) next.default_image = resp.url;
    emit("update:modelValue", next);
    delete failed[cat.name];
  } catch (e) {
    failed[cat.name] = file;
    notifyError(e, t("schema.gallery.uploadFailed"));
  } finally {
    uploading[cat.name] = false;
  }
}
</script>
