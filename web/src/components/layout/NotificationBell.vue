<template>
  <!-- Dialogue non modal (audit U-005) : avec role="dialog", la cloche porte aria-haspopup et aria-expanded. Element
       Plus 2.14 ne transmet pas focus-on-show ni trapping au panneau : le focus y entre à l'ouverture, Tab y reste,
       Échap le ferme et rend le focus à la cloche. -->
  <ElPopover
    ref="popover"
    trigger="click"
    placement="bottom-end"
    :width="340"
    role="dialog"
    :aria-label="t('notifications.title')"
    @after-enter="onOpened"
  >
    <template #reference>
      <button
        ref="bell"
        type="button"
        class="relative flex size-11 items-center justify-center rounded-full text-ink hover:bg-soft"
        data-test="notification-bell"
      >
        <i class="pi pi-bell text-lg" aria-hidden="true"></i>
        <span class="sr-only">{{ t("notifications.open", { n: badge }) }}</span>
        <span
          v-if="badge > 0"
          class="absolute top-1 right-1 min-w-5 rounded-full bg-accent px-1 font-mono text-[11px] font-bold text-accent-ink"
          aria-hidden="true"
          >{{ badge > 99 ? "99+" : badge }}</span
        >
      </button>
    </template>

    <div
      ref="panel"
      tabindex="-1"
      class="flex flex-col gap-2 outline-none"
      data-test="notification-panel"
      @keydown="onPanelKeydown"
    >
      <div class="flex items-center justify-between gap-2">
        <strong>{{ t("notifications.title") }}</strong>
        <ElButton
          v-if="store.unread > 0"
          text
          size="small"
          @click="store.markRead().catch(notifyError)"
          >{{ t("notifications.markAll") }}</ElButton
        >
      </div>
      <RouterLink
        v-if="store.toReview > 0"
        :to="{ path: '/proposals', query: { scope: 'review' } }"
        class="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-ink"
        data-test="to-review"
        >{{ t("notifications.toReview", store.toReview) }}</RouterLink
      >
      <RouterLink
        v-if="store.toModerate > 0"
        to="/moderation"
        class="rounded-lg bg-danger/12 px-3 py-2 text-sm font-semibold text-danger"
        data-test="to-moderate"
        >{{ t("notifications.toModerate", store.toModerate) }}</RouterLink
      >
      <LoadError v-if="error" inset :error="error" @retry="retry" />
      <p
        v-else-if="!loading && store.items.length === 0"
        class="text-sm text-muted"
      >
        {{ t("notifications.none") }}
      </p>
      <ul v-else class="flex flex-col">
        <li v-for="n in store.items" :key="n.id">
          <RouterLink
            :to="link(n)"
            class="flex flex-col rounded-lg px-2 py-1.5 text-sm hover:bg-soft"
            :class="n.read_at ? 'text-muted' : 'font-semibold text-ink'"
            @click="read(n)"
          >
            <span>{{ text(n) }}</span>
            <span class="font-mono text-[11px] text-muted">{{
              new Date(n.created_at).toLocaleString(lang, {
                dateStyle: "short",
                timeStyle: "short",
              })
            }}</span>
          </RouterLink>
        </li>
      </ul>
    </div>
  </ElPopover>
</template>

<script setup lang="ts">
// Cloche des notifications (P4-3c) : non lues, et propositions à relire pour un admin ou un contributeur.
// Relue à chaque changement de page ; un clic sur une notification la marque comme lue.
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { useLang } from "@/composables/useLang";
import { useLoad } from "@/composables/useLoad";
import { useNotify } from "@/composables/useNotify";
import { useNotificationsStore } from "@/stores/notifications";
import { formatDay } from "@/lib/loans";
import LoadError from "@/components/common/LoadError.vue";
import type { AppNotification } from "@/api/types";

const { t } = useI18n();
const { lang } = useLang();
const { notifyError } = useNotify();
const route = useRoute();
const store = useNotificationsStore();

const badge = computed(() => store.unread + store.toReview + store.toModerate);

const popover = ref<{ hide: () => void }>();
const bell = ref<HTMLButtonElement>();
const panel = ref<HTMLElement>();

function focusables(): HTMLElement[] {
  return [
    ...(panel.value?.querySelectorAll<HTMLElement>(
      "a[href], button:not([disabled])",
    ) ?? []),
  ];
}

const { loading, error, load } = useLoad(() => store.refresh());

/** « Réessayer » disparaît avec l'échec : le focus reste dans le panneau. */
function retry() {
  panel.value?.focus();
  load();
}

function onOpened() {
  load();
  (focusables()[0] ?? panel.value)?.focus();
}

function onPanelKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.stopPropagation();
    popover.value?.hide();
    bell.value?.focus();
    return;
  }
  if (e.key !== "Tab") return;
  const list = focusables();
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (!first || !last) e.preventDefault();
  else if (e.shiftKey && (active === first || active === panel.value)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

function text(n: AppNotification): string {
  // Rappel de retard : texte du prêteur ou de l'emprunteur (P7-3).
  const kind =
    n.kind === "loan_overdue" && n.payload.borrowed
      ? "loan_overdue_borrowed"
      : n.kind;
  return t(`notifications.kinds.${kind}`, {
    borrower: n.payload.borrower ?? "",
    date: n.payload.expires_at
      ? formatDay(n.payload.expires_at, lang.value)
      : "",
    by: n.payload.by_review_author
      ? t("notifications.reviewAuthor")
      : n.payload.by_member
        ? t("notifications.member")
        : (n.payload.by ?? t("notifications.someone")),
    title: n.payload.title ?? "",
    reason: n.payload.reason ?? "",
    decision: n.payload.decision ?? "",
  });
}

/** Recommandation, amis : leur page ; sinon la proposition ou la fiche. */
function link(n: AppNotification): string {
  if (n.kind === "recommendation") return "/recommendations";
  if (
    n.kind === "loan_started" ||
    (n.kind === "loan_overdue" && n.payload.borrowed)
  )
    return "/loans?tab=borrowed";
  if (n.kind === "loan_overdue") return "/loans";
  if (n.kind === "gift_given") return "/loans?tab=received";
  if (n.kind.startsWith("gift_")) return "/loans?tab=gifts";
  if (n.kind === "friend_request" || n.kind === "friend_accepted")
    return "/members";
  // Masquage ou réponse à une contestation (Phase 8, lot 4b) : la page de la décision, ses motifs, son recours.
  if (
    (n.kind.endsWith("_hidden") || n.kind.startsWith("appeal_")) &&
    n.payload.target_kind &&
    n.payload.target_id
  )
    return `/decision/${n.payload.target_kind}/${n.payload.target_id}`;
  if (n.payload.proposal_id) return `/proposals/${n.payload.proposal_id}`;
  return n.payload.item_id ? `/items/${n.payload.item_id}` : "/proposals";
}

function read(n: AppNotification) {
  if (!n.read_at) store.markRead([n.id]).catch(notifyError);
}

/** Erreur réseau silencieuse ici : la cloche n'est pas le contenu de la page. */
const refresh = () => store.refresh().catch(() => undefined);
onMounted(refresh);
watch(() => route.path, refresh);
</script>
