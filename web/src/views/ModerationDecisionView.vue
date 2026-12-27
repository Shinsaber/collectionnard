<template>
  <article class="mx-auto flex w-full max-w-2xl flex-col gap-5">
    <!-- Exposé des motifs d'un masquage, lu par l'auteur du contenu (Phase 8, lot 4b ; DSA art. 17), et sa
         contestation (art. 20) : un autre modérateur, ou un admin, la réexamine. -->
    <PageHeader :title="t('appeals.decision.title')" />
    <AppSpinner v-if="loading" />
    <LoadError
      v-else-if="error"
      :error="error"
      :not-found-text="t('appeals.decision.unknown')"
      @retry="load"
    />
    <template v-else-if="decision">
      <section
        class="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card"
        data-test="decision"
      >
        <p>{{ t("appeals.decision.intro") }}</p>
        <p class="font-mono text-xs uppercase tracking-wide text-muted">
          {{
            t("appeals.decision.kind", {
              kind: t(`moderation.kinds.${decision.target_kind}`),
              date: day(decision.decided_at),
            })
          }}
        </p>
        <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
          <dt class="font-semibold">{{ t("appeals.decision.reason") }}</dt>
          <dd class="whitespace-pre-line">{{ decision.reason }}</dd>
          <dt class="font-semibold">{{ t("appeals.decision.ground") }}</dt>
          <dd data-test="decision-ground">
            {{
              decision.ground
                ? t(`appeals.grounds.${decision.ground}`)
                : t("appeals.decision.noGround")
            }}
          </dd>
        </dl>
        <p class="text-sm text-muted">{{ t("appeals.decision.human") }}</p>
        <h2 class="font-bold">{{ t("appeals.decision.excerpt") }}</h2>
        <blockquote
          class="whitespace-pre-line rounded-lg bg-soft p-3 text-sm [overflow-wrap:anywhere]"
        >
          {{ decision.excerpt }}
        </blockquote>
        <p class="font-semibold" data-test="decision-state">
          {{
            decision.hidden
              ? t("appeals.decision.stillHidden")
              : t("appeals.decision.restored")
          }}
        </p>
        <RouterLink
          v-if="decision.item_id"
          :to="`/items/${decision.item_id}`"
          class="inline-flex min-h-6 items-center self-start text-link underline pointer-coarse:min-h-11"
          >{{ t("appeals.decision.openItem") }}</RouterLink
        >
        <p class="text-sm">{{ t("appeals.decision.redress") }}</p>
      </section>

      <section
        v-if="decision.appeal || canAppeal"
        class="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card"
        data-test="appeal"
      >
        <h2
          ref="appealTitle"
          tabindex="-1"
          class="text-lg font-bold outline-none"
        >
          {{ t("appeals.appeal.title") }}
        </h2>
        <template v-if="decision.appeal">
          <p class="font-semibold" data-test="appeal-status">
            {{
              t(`appeals.appeal.${decision.appeal.status}`, {
                date: day(
                  decision.appeal.decided_at ?? decision.appeal.created_at,
                ),
              })
            }}
          </p>
          <h3 class="font-semibold">{{ t("appeals.appeal.yours") }}</h3>
          <p class="whitespace-pre-line">{{ decision.appeal.message }}</p>
          <template v-if="decision.appeal.decision">
            <h3 class="font-semibold">{{ t("appeals.appeal.answer") }}</h3>
            <p class="whitespace-pre-line" data-test="appeal-answer">
              {{ decision.appeal.decision }}
            </p>
          </template>
        </template>
        <form
          v-if="canAppeal"
          class="flex flex-col gap-2"
          data-test="appeal-form"
          @submit.prevent="send"
        >
          <label :for="`${uid}-message`" class="font-semibold">{{
            t("appeals.appeal.message")
          }}</label>
          <ElInput
            :id="`${uid}-message`"
            v-model="message"
            type="textarea"
            :autosize="{ minRows: 3, maxRows: 10 }"
            maxlength="2000"
            :aria-describedby="`${uid}-help`"
          />
          <small :id="`${uid}-help`" class="text-xs text-muted">{{
            t("appeals.appeal.help")
          }}</small>
          <ElButton
            type="primary"
            native-type="submit"
            class="self-start"
            :loading="sending"
            :disabled="message.trim().length < 10"
            data-test="appeal-submit"
            >{{ t("appeals.appeal.submit") }}</ElButton
          >
        </form>
      </section>
    </template>
  </article>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { appealApi } from "@/api/client";
import type { ModeratedKind, ModerationDecision } from "@/api/types";
import { useAnnounce } from "@/composables/useAnnounce";
import { useLang } from "@/composables/useLang";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useNotify } from "@/composables/useNotify";
import AppSpinner from "@/components/common/AppSpinner.vue";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";

const props = defineProps<{ kind: ModeratedKind; id: string }>();
const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const { announce } = useAnnounce();
const uid = useId();

const decision = ref<ModerationDecision | null>(null);
const loading = ref(true);
const error = ref<unknown>(null);
const message = ref("");
const sending = ref(false);
const appealTitle = ref<HTMLElement | null>(null);
useLeaveGuard(
  () => message.value.trim() !== "",
  () => t("common.leaveGuard.unsent"),
);

/** Un masquage encore en vigueur se conteste, une contestation à la fois. */
const canAppeal = computed(
  () => !!decision.value?.hidden && decision.value.appeal?.status !== "open",
);

const day = (iso: string) => new Date(iso).toLocaleDateString(lang.value);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    decision.value = await appealApi.decision(props.kind, props.id);
  } catch (e) {
    error.value = e;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
// D'une décision à l'autre (notifications), la page reste montée.
watch(
  () => [props.kind, props.id],
  () => {
    message.value = "";
    void load();
  },
);

async function send() {
  if (!decision.value) return;
  sending.value = true;
  try {
    decision.value.appeal = await appealApi.create(
      props.kind,
      props.id,
      message.value.trim(),
    );
    message.value = "";
    notifySuccess(t("appeals.appeal.sent"));
    announce(t("appeals.appeal.sent"));
    await nextTick();
    appealTitle.value?.focus();
  } catch (e) {
    notifyError(e);
  } finally {
    sending.value = false;
  }
}
</script>
