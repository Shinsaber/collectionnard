<template>
  <div class="flex max-w-5xl flex-col gap-6">
    <PageHeader :title="t('account.users.title')">
      <template #subtitle>
        <p class="text-[15px] text-muted">{{ t("account.users.help") }}</p>
      </template>
    </PageHeader>

    <section class="rounded-2xl bg-surface p-5 shadow-card">
      <ElTable v-loading="loading" :data="users" size="small" data-test="users">
        <ElTableColumn :label="t('account.users.account')" min-width="220">
          <template #default="{ row }">
            <div class="flex items-center gap-3">
              <UserAvatar :user="row as User" :size="32" />
              <div class="flex min-w-0 flex-col">
                <span class="truncate font-semibold">{{
                  (row as User).display_name || (row as User).username
                }}</span>
                <span class="truncate font-mono text-xs text-muted"
                  >{{ (row as User).username }} ·
                  {{ (row as User).email }}</span
                >
              </div>
            </div>
          </template>
        </ElTableColumn>
        <ElTableColumn :label="t('account.role')" width="150">
          <template #default="{ row }">
            <ElSelect
              :model-value="(row as User).role"
              size="small"
              :disabled="isSelf(row as User)"
              :aria-label="
                t('account.users.roleOf', { name: (row as User).username })
              "
              @update:model-value="
                (v: string) => update(row as User, { role: v as User['role'] })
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
          </template>
        </ElTableColumn>
        <ElTableColumn :label="t('account.users.active')" width="110">
          <template #default="{ row }">
            <ElSwitch
              :model-value="!(row as User).disabled_at"
              :disabled="isSelf(row as User)"
              :aria-label="
                t('account.users.activeOf', { name: (row as User).username })
              "
              @update:model-value="
                (v: string | number | boolean) =>
                  update(row as User, { disabled: !v })
              "
            />
          </template>
        </ElTableColumn>
        <ElTableColumn width="300" align="right">
          <template #default="{ row }">
            <!-- Nommé par son compte, et occupé le temps de la requête : un double clic créait deux liens (audit U-048). -->
            <ElButton
              size="small"
              :loading="linking === (row as User).id"
              :aria-label="
                t('account.users.resetLinkFor', {
                  name: (row as User).username,
                })
              "
              @click="resetLink(row as User)"
            >
              <i class="pi pi-key mr-2" aria-hidden="true"></i>
              {{ t("account.users.resetLink") }}
            </ElButton>
            <!-- Phase 8 : son propre compte se supprime depuis « Mon profil ». -->
            <ElButton
              v-if="(row as User).id !== auth.user?.id"
              size="small"
              type="danger"
              plain
              :loading="deleting === (row as User).id"
              :aria-label="
                t('account.users.deleteFor', { name: (row as User).username })
              "
              data-test="delete-user"
              @click="remove(row as User)"
            >
              {{ t("account.users.delete") }}
            </ElButton>
          </template>
        </ElTableColumn>
      </ElTable>
      <ElPagination
        v-if="total > perPage"
        class="mt-4"
        layout="prev, pager, next"
        :total="total"
        :page-size="perPage"
        :current-page="page"
        @current-change="(p: number) => load(p)"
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
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { userApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useNotify } from "@/composables/useNotify";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useReasonPrompt } from "@/composables/useReasonPrompt";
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

const users = ref<User[]>([]);
const total = ref(0);
const page = ref(1);
const perPage = 50;
const loading = ref(true);
const link = ref("");
const linkFor = ref("");
const linkExpires = ref<string | undefined>();

/** Un admin ne peut ni se désactiver ni se retirer le rôle admin (le serveur le refuse aussi). */
function isSelf(u: User): boolean {
  return u.id === auth.user?.id;
}

async function load(p = page.value) {
  loading.value = true;
  try {
    const res = await userApi.list({ page: p, per_page: perPage });
    users.value = res.data;
    total.value = res.total;
    page.value = p;
  } catch (e) {
    notifyError(e);
  } finally {
    loading.value = false;
  }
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
    users.value = users.value.map((x) => (x.id === u.id ? updated : x));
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

/** Phase 8, lot 2 : ses avis, commentaires et articles sont effacés, son nom et son e-mail gardés cinq ans (lot 7). */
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
    await load(
      users.value.length === 1 && page.value > 1 ? page.value - 1 : page.value,
    );
  } catch (e) {
    notifyError(e);
  } finally {
    deleting.value = null;
  }
}

onMounted(() => load(1));
</script>
