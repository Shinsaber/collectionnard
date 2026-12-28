<template>
  <article class="mx-auto flex w-full max-w-2xl flex-col gap-5">
    <!-- Signalement d'un contenu illicite par toute personne (Phase 8, lot 4 ; DSA art. 16) : formulaire public,
         vérification anti-robot sans tiers, lien de suivi montré une fois. -->
    <PageHeader :title="t('notices.title')" />
    <template v-if="!link">
      <p>{{ t("notices.intro") }}</p>
      <form
        class="flex flex-col gap-4"
        data-test="notice-form"
        @submit.prevent="submit"
      >
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-url`" :class="labelClass">{{
            t("notices.url")
          }}</label>
          <ElInput
            :id="`${id}-url`"
            v-model="form.url"
            type="url"
            size="large"
            :aria-describedby="`${id}-url-help`"
          />
          <small :id="`${id}-url-help`" class="text-xs text-muted">{{
            t("notices.urlHelp")
          }}</small>
        </div>
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-category`" :class="labelClass">{{
            t("notices.category")
          }}</label>
          <ElSelect
            :id="`${id}-category`"
            v-model="form.category"
            size="large"
            data-test="notice-category"
          >
            <ElOption
              v-for="c in CATEGORIES"
              :key="c"
              :value="c"
              :label="t(`notices.categories.${c}`)"
            />
          </ElSelect>
        </div>
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-explanation`" :class="labelClass">{{
            t("notices.explanation")
          }}</label>
          <ElInput
            :id="`${id}-explanation`"
            v-model="form.explanation"
            type="textarea"
            :autosize="{ minRows: 4, maxRows: 12 }"
            maxlength="5000"
            :aria-describedby="`${id}-explanation-help`"
          />
          <small :id="`${id}-explanation-help`" class="text-xs text-muted">{{
            t("notices.explanationHelp")
          }}</small>
        </div>
        <div v-for="f in contactFields" :key="f" class="flex flex-col gap-1.5">
          <label :for="`${id}-${f}`" :class="labelClass"
            >{{ t(`notices.${f}`) }}
            <span v-if="anonymous" class="normal-case tracking-normal">
              ({{ t("notices.optional") }})</span
            ></label
          >
          <ElInput
            :id="`${id}-${f}`"
            v-model="form[f]"
            size="large"
            :type="f === 'email' ? 'email' : 'text'"
            :autocomplete="f === 'email' ? 'email' : 'name'"
          />
        </div>
        <ElCheckbox v-model="form.good_faith" data-test="good-faith">{{
          t("notices.goodFaith")
        }}</ElCheckbox>
        <p class="text-sm text-muted">
          <a
            href="https://www.internet-signalement.gouv.fr"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11"
            >{{ t("notices.pharos") }}</a
          >
        </p>
        <ElAlert
          v-if="error"
          type="error"
          :closable="false"
          show-icon
          :title="error"
        />
        <ElButton
          type="primary"
          size="large"
          native-type="submit"
          class="self-start"
          :loading="sending"
          :disabled="!ready"
          data-test="notice-submit"
          >{{ solving ? t("notices.solving") : t("notices.submit") }}</ElButton
        >
      </form>
    </template>
    <section
      v-else
      class="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card"
      data-test="notice-sent"
    >
      <h2 ref="sentTitle" tabindex="-1" class="text-lg font-bold outline-none">
        {{ t("notices.sent") }}
      </h2>
      <p>{{ t("notices.sentIntro") }}</p>
      <label :for="`${id}-link`" :class="labelClass">{{
        t("notices.link")
      }}</label>
      <ElInput :id="`${id}-link`" :model-value="link" readonly size="large" />
      <ElButton class="self-start" data-test="copy-link" @click="copy">{{
        t("notices.copy")
      }}</ElButton>
    </section>
  </article>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { extractApiError, noticeApi } from "@/api/client";
import type { NoticeCategory } from "@/api/types";
import { useDirty } from "@/composables/useDirty";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useNotify } from "@/composables/useNotify";
import { solveChallenge } from "@/lib/pow";
import PageHeader from "@/components/common/PageHeader.vue";

const CATEGORIES: NoticeCategory[] = [
  "hate",
  "harassment",
  "defamation",
  "child_abuse",
  "terrorism",
  "intellectual_property",
  "privacy",
  "other",
];
const contactFields = ["name", "email"] as const;

const { t } = useI18n();
const route = useRoute();
const { notifyError, notifySuccess } = useNotify();
const id = useId();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

// Ouvert depuis le pied de page d'une page de l'application : son adresse est déjà là.
const fromPage = route.query.url;
const form = reactive({
  url: typeof fromPage === "string" ? fromPage : "",
  category: "harassment" as NoticeCategory,
  explanation: "",
  name: "",
  email: "",
  good_faith: false,
});
/** Contenu pédopornographique : ni nom ni e-mail exigés (DSA art. 16.2.c). */
const anonymous = computed(() => form.category === "child_abuse");
const ready = computed(
  () =>
    form.url.trim() !== "" &&
    form.explanation.trim().length >= 10 &&
    form.good_faith &&
    (anonymous.value || (form.name.trim() !== "" && form.email.trim() !== "")),
);

const sending = ref(false);
const solving = ref(false);
const error = ref("");
const link = ref("");
const sentTitle = ref<HTMLElement | null>(null);
const { dirty } = useDirty(() => form);
useLeaveGuard(
  () => dirty.value && !link.value,
  () => t("common.leaveGuard.unsent"),
);

async function submit() {
  error.value = "";
  sending.value = true;
  try {
    solving.value = true;
    const challenge = await solveChallenge(await noticeApi.challenge());
    solving.value = false;
    const token = await noticeApi.create({ ...form, challenge });
    link.value = `${window.location.origin}/report/status?token=${encodeURIComponent(token)}`;
    await nextTick();
    sentTitle.value?.focus();
  } catch (e) {
    error.value = extractApiError(e).message;
  } finally {
    sending.value = false;
    solving.value = false;
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    notifySuccess(t("notices.copied"));
  } catch (e) {
    notifyError(e);
  }
}
</script>
