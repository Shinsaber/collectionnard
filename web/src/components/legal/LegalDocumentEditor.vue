<template>
  <div class="flex flex-col gap-4">
    <!-- Édition d'un texte légal (Phase 8) : une langue à la fois, aperçu rendu comme la page publique, publication
       d'une nouvelle version. -->
    <AppSpinner v-if="loading" />
    <LoadError v-else-if="error" :error="error" @retry="load" />
    <template v-else>
      <p
        class="font-mono text-xs uppercase tracking-wide text-muted"
        data-test="current-version"
      >
        {{
          current
            ? t("legal.admin.current", {
                version: current.version,
                date: new Date(current.published_at).toLocaleDateString(uiLang),
              })
            : t("legal.admin.none")
        }}
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <ElRadioGroup
          v-model="lang"
          :aria-label="t('legal.admin.lang')"
          data-test="text-lang"
        >
          <ElRadioButton v-for="l in LANGS" :key="l" :value="l">{{
            LANG_NAMES[l]
          }}</ElRadioButton>
        </ElRadioGroup>
        <ElRadioGroup v-model="mode" :aria-label="t('legal.admin.preview')">
          <ElRadioButton value="write">{{
            t("legal.admin.write")
          }}</ElRadioButton>
          <ElRadioButton value="preview" data-test="preview-mode">{{
            t("legal.admin.preview")
          }}</ElRadioButton>
        </ElRadioGroup>
        <ElButton data-test="from-template" @click="fromTemplate">{{
          t("legal.admin.fromTemplate")
        }}</ElButton>
      </div>
      <template v-if="mode === 'write'">
        <label :for="textId" class="sr-only">{{
          t("legal.admin.text", { lang: LANG_NAMES[lang] })
        }}</label>
        <ElInput
          :id="textId"
          v-model="texts[lang]"
          type="textarea"
          :autosize="{ minRows: 14, maxRows: 40 }"
          :lang="lang"
          class="font-mono"
          data-test="text"
        />
      </template>
      <div
        v-else
        class="rounded-2xl bg-surface p-5 shadow-card"
        data-test="preview"
      >
        <MarkdownBody
          v-if="texts[lang].trim()"
          :source="texts[lang]"
          document
          :lang="lang"
          class="legal-body"
        />
        <p v-else class="text-sm text-muted">
          {{ t("legal.admin.emptyPreview") }}
        </p>
      </div>
      <ElAlert
        v-if="hasPlaceholders"
        type="warning"
        :closable="false"
        show-icon
        :title="t('legal.admin.placeholders')"
        data-test="placeholders"
      />
      <div v-if="kind === 'terms'" class="flex flex-col gap-1">
        <ElCheckbox
          v-model="requiresAcceptance"
          data-test="requires-acceptance"
          >{{ t("legal.admin.requiresAcceptance") }}</ElCheckbox
        >
        <small class="text-xs text-muted">{{
          t("legal.admin.requiresHint")
        }}</small>
      </div>
      <div>
        <ElButton
          type="primary"
          :disabled="!dirty || !hasText"
          :loading="publishing"
          data-test="publish"
          @click="publish"
          >{{ t("legal.admin.publish", { version: nextVersion }) }}</ElButton
        >
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { isAxiosError } from "axios";
import { legalApi } from "@/api/client";
import type { LegalDocument, LegalKind } from "@/api/types";
import { LANGS, LANG_NAMES, type Lang } from "@/i18n/langs";
import { useAnnounce } from "@/composables/useAnnounce";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLang } from "@/composables/useLang";
import { useNotify } from "@/composables/useNotify";
import { legalTemplate } from "@/lib/legal";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import MarkdownBody from "@/components/review/MarkdownBody.vue";

const props = defineProps<{ kind: LegalKind }>();
const emit = defineEmits<{ dirty: [boolean] }>();

const { t } = useI18n();
const { lang: uiLang } = useLang();
const { confirm } = useConfirmDialog();
const { notifyError, notifySuccess } = useNotify();
const { announce } = useAnnounce();
const textId = useId();

const loading = ref(true);
const error = ref<unknown>(null);
const current = ref<LegalDocument | null>(null);
const lang = ref<Lang>(uiLang.value);
const mode = ref<"write" | "preview">("write");
const empty = () =>
  Object.fromEntries(LANGS.map((l) => [l, ""])) as Record<Lang, string>;
const texts = reactive(empty());
/** Textes de la version publiée, pour savoir s'il y a quelque chose à publier. */
const published = ref(empty());
const requiresAcceptance = ref(true);
const publishing = ref(false);

const dirty = computed(() =>
  LANGS.some((l) => texts[l] !== published.value[l]),
);
watch(dirty, (d) => emit("dirty", d), { immediate: true });
const hasText = computed(() => LANGS.some((l) => texts[l].trim() !== ""));
const nextVersion = computed(() => (current.value?.version ?? 0) + 1);
/** `[à compléter]` des modèles ; un lien Markdown (`[texte](url)`) n'en est pas un. */
const hasPlaceholders = computed(() =>
  LANGS.some((l) => /\[[^\]\n]+\](?!\()/.test(texts[l])),
);

function show(doc: LegalDocument | null) {
  current.value = doc;
  const body = empty();
  for (const l of LANGS) body[l] = doc?.body[l] ?? "";
  published.value = body;
  Object.assign(texts, body);
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    show(await legalApi.get(props.kind));
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 404) show(null);
    else error.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function fromTemplate() {
  const name = LANG_NAMES[lang.value];
  if (
    texts[lang.value].trim() &&
    !(await confirm({
      message: t("legal.admin.templateConfirm", { lang: name }),
      danger: true,
    }))
  )
    return;
  texts[lang.value] = await legalTemplate(props.kind, lang.value);
}

async function publish() {
  const version = nextVersion.value;
  const asks = props.kind === "terms" && requiresAcceptance.value;
  const ok = await confirm({
    message: t(
      asks ? "legal.admin.publishConfirmAccept" : "legal.admin.publishConfirm",
      { version },
    ),
  });
  if (!ok) return;
  publishing.value = true;
  try {
    const body = Object.fromEntries(
      LANGS.filter((l) => texts[l].trim()).map((l) => [l, texts[l]]),
    );
    show(
      await legalApi.publish(props.kind, {
        body,
        requires_acceptance: asks,
      }),
    );
    const done = t("legal.admin.published", { version });
    notifySuccess(done);
    announce(done);
  } catch (e) {
    notifyError(e);
  } finally {
    publishing.value = false;
  }
}
</script>
