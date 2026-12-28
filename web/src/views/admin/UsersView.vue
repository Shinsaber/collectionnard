<template>
  <div class="flex max-w-5xl flex-col gap-6">
    <PageHeader :title="t('account.users.title')">
      <template #subtitle>
        <p class="text-[15px] text-muted">{{ t("account.users.help") }}</p>
      </template>
    </PageHeader>

    <section class="rounded-2xl bg-surface p-5 shadow-card">
      <!-- Une ligne par compte, qui passe à la ligne sur un écran étroit : un tableau y laissait ses actions hors de
           vue (version 1.0, lot 8). -->
      <LoadError v-if="loadError" :error="loadError" @retry="load" />
      <ul
        v-else
        v-loading="list.loading.value"
        class="flex flex-col divide-y divide-line"
        data-test="users"
      >
        <li
          v-for="u in list.data.value"
          :key="u.id"
          class="flex flex-wrap items-center gap-x-5 gap-y-3 py-3.5"
          data-test="user-row"
        >
          <div class="flex min-w-0 flex-[1_1_240px] items-center gap-3">
            <UserAvatar :user="u" :size="36" />
            <div class="flex min-w-0 flex-col">
              <span class="truncate font-semibold">{{
                u.display_name || u.username
              }}</span>
              <span class="truncate font-mono text-xs text-muted"
                >{{ u.username }} · {{ u.email }}</span
              >
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
            <ElSelect
              class="w-40!"
              :model-value="u.role"
              size="small"
              :disabled="isSelf(u)"
              :aria-label="t('account.users.roleOf', { name: u.username })"
              @update:model-value="
                (v: string) => update(u, { role: v as User['role'] })
              "
            >
              <ElOption :label="t('account.roles.user')" value="user" />
              <ElOption
                :label="t('account.roles.contributor')"
                value="contributor"
              />
              <ElOption
                :label="t('account.roles.moderator')"
                value="moderator"
              />
              <ElOption :label="t('account.roles.admin')" value="admin" />
            </ElSelect>
            <ElSwitch
              :active-text="t('account.users.active')"
              :model-value="!u.disabled_at"
              :disabled="isSelf(u)"
              :aria-label="t('account.users.activeOf', { name: u.username })"
              @update:model-value="
                (v: string | number | boolean) => update(u, { disabled: !v })
              "
            />
          </div>
          <div class="btn-row flex flex-wrap gap-2">
            <!-- Nommé par son compte, et occupé le temps de la requête : un double clic créait deux liens (audit U-048). -->
            <ElButton
              size="small"
              :loading="linking === u.id"
              :aria-label="
                t('account.users.resetLinkFor', {
                  name: u.username,
                })
              "
              @click="resetLink(u)"
            >
              <i class="pi pi-key mr-2" aria-hidden="true"></i>
              {{ t("account.users.resetLink") }}
            </ElButton>
            <!-- Phase 8 : son propre compte se supprime depuis « Mon profil » ; grisé ici, les lignes restent alignées. -->
            <ElButton
              size="small"
              type="danger"
              plain
              :disabled="isSelf(u)"
              :title="isSelf(u) ? t('account.users.deleteSelf') : undefined"
              :loading="deleting === u.id"
              :aria-label="t('account.users.deleteFor', { name: u.username })"
              data-test="delete-user"
              @click="remove(u)"
            >
              {{ t("account.users.delete") }}
            </ElButton>
          </div>
        </li>
      </ul>
      <ElPagination
        hide-on-single-page
        class="mt-4"
        layout="prev, pager, next"
        :total="list.total.value"
        :page-size="list.perPage.value"
        :current-page="page"
        @current-change="list.goToPage"
      />
    </section>

    <InvitationsCard admin />

    <ReservedNameCard />

    <OneTimeLinkDialog
      :url="link"
      :title="t('account.users.resetLinkTitle', { name: linkFor })"
      :expires-at="linkExpires"
      @close="link = ''"
    />
  </div>
</template>

<script setup lang="ts">
// Comptes de l'instance (admin, P4-0) : rôle, activation, lien de réinitialisation ; invitations ; noms réservés des
// comptes supprimés (audit S-023).
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { userApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useLoad } from "@/composables/useLoad";
import { usePagination } from "@/composables/usePagination";
import { useQueryState } from "@/composables/useQueryState";
import { useReasonPrompt } from "@/composables/useReasonPrompt";
import LoadError from "@/components/common/LoadError.vue";
import PageHeader from "@/components/common/PageHeader.vue";
import InvitationsCard from "@/components/account/InvitationsCard.vue";
import ReservedNameCard from "@/components/account/ReservedNameCard.vue";
import OneTimeLinkDialog from "@/components/account/OneTimeLinkDialog.vue";
import UserAvatar from "@/components/account/UserAvatar.vue";
import type { User, UserUpdate } from "@/api/types";

const { t } = useI18n();
const auth = useAuthStore();
const { notifyError, notifySuccess } = useNotify();
const { confirm } = useConfirmDialog();
const { askReason } = useReasonPrompt();

// Page dans l'adresse (audit C-035).
const page = useQueryState("page", 1);
const list = usePagination(
  (params: Record<string, unknown>) => userApi.list(params),
  { page },
);
list.perPage.value = 50;
/** Échec du chargement, montré à la place de la liste (audit U-027). */
const { error: loadError, load } = useLoad(() => list.load());
const link = ref("");
const linkFor = ref("");
const linkExpires = ref<string | undefined>();

/** Un admin ne peut ni se désactiver ni se retirer le rôle admin (le serveur le refuse aussi). */
function isSelf(u: User): boolean {
  return u.id === auth.user?.id;
}

/**
 * Question posée avant un changement de rôle, ou `null` : le promouvoir modérateur ou administrateur, lui retirer le
 * rôle administrateur (audit U-041 : un choix sur la mauvaise ligne donnait aussitôt tous les droits).
 */
function question(u: User, change: UserUpdate): string | null {
  const role = change.role;
  if (!role || role === u.role) return null;
  const params = { name: u.username, role: t(`account.roles.${role}`) };
  if (role === "admin" || role === "moderator")
    return t("account.users.promoteConfirm", params);
  if (u.role === "admin") return t("account.users.demoteConfirm", params);
  return null;
}

async function update(u: User, change: UserUpdate) {
  if (change.disabled) {
    // Une désactivation dit pourquoi (Phase 8, lot 4b) : la personne lit le motif quand elle tente de se connecter.
    const reason = await askReason({
      message: t("account.users.disableConfirm", { name: u.username }),
      action: t("account.users.disable"),
    });
    if (reason === null) return;
    change = { ...change, disabled_reason: reason };
  } else {
    const message = question(u, change);
    if (message && !(await confirm({ message, danger: true }))) return;
  }
  try {
    const updated = await userApi.update(u.id, change);
    list.data.value = list.data.value.map((x) => (x.id === u.id ? updated : x));
    notifySuccess(t("account.users.saved", { name: u.username }));
  } catch (e) {
    notifyError(e);
  }
}

const linking = ref<string | null>(null);
async function resetLink(u: User) {
  if (linking.value) return;
  linking.value = u.id;
  try {
    const res = await userApi.resetLink(u.id);
    linkFor.value = u.username;
    linkExpires.value = res.expires_at;
    link.value = `${window.location.origin}/reset-password?token=${encodeURIComponent(res.token)}`;
  } catch (e) {
    notifyError(e);
  } finally {
    linking.value = null;
  }
}

/** Phase 8, lot 2 : ses avis, commentaires et articles sont effacés, son e-mail gardé cinq ans, son nom un an. */
const deleting = ref<string | null>(null);
async function remove(u: User) {
  const name = u.username;
  const ok = await confirm({
    message: t("account.users.deleteConfirm", { name }),
    confirmText: t("account.users.delete"),
    danger: true,
  });
  if (!ok) return;
  deleting.value = u.id;
  try {
    await userApi.delete(u.id);
    notifySuccess(t("account.users.deleted", { name }));
    await load();
  } catch (e) {
    notifyError(e);
  } finally {
    deleting.value = null;
  }
}

watch(page, load);
onMounted(load);
</script>
