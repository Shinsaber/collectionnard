<template>
  <section class="flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-card">
    <h2 class="text-lg font-extrabold tracking-tight">
      {{ t("account.profile.section") }}
    </h2>
    <!-- Masqué par la modération (Phase 8, lot 4c) : ses champs sont la copie mise à l'écart, lue par lui seul. -->
    <ElAlert
      v-if="auth.user?.profile_hidden"
      type="warning"
      :closable="false"
      show-icon
      :title="
        t('account.profile.hidden', {
          reason: auth.user.profile_hidden.reason,
        })
      "
      data-test="profile-hidden"
    >
      <RouterLink
        :to="`/decision/profile/${auth.user.id}`"
        class="inline-flex min-h-6 items-center text-link underline pointer-coarse:min-h-11"
        >{{ t("account.profile.hiddenDecision") }}</RouterLink
      >
    </ElAlert>
    <form
      class="flex flex-col gap-4"
      data-test="profile-form"
      @submit.prevent="saveProfile"
    >
      <div class="flex flex-wrap items-center gap-4">
        <UserAvatar :user="preview" :size="72" />
        <!-- Un vrai bouton, qui ouvre le sélecteur de fichier : son focus se voit, l'entrée reste hors de
             l'ordre de tabulation (audit U-025). -->
        <div class="flex flex-wrap gap-2">
          <ElButton
            :loading="uploading"
            data-test="avatar-choose"
            @click="avatarInput?.click()"
          >
            <i
              v-if="!uploading"
              class="pi pi-image mr-2"
              aria-hidden="true"
            ></i>
            {{ t("account.profile.avatarChoose") }}
          </ElButton>
          <input
            ref="avatarInput"
            type="file"
            accept="image/*"
            class="hidden"
            :aria-label="t('account.profile.avatarChoose')"
            @change="uploadAvatar"
          />
          <ElButton v-if="form.avatar" text @click="form.avatar = ''">{{
            t("account.profile.avatarRemove")
          }}</ElButton>
        </div>
      </div>
      <div class="flex flex-col gap-1.5">
        <label :for="`${id}-name`" :class="labelClass">{{
          t("account.displayName")
        }}</label>
        <ElInput
          :id="`${id}-name`"
          v-model="form.display_name"
          maxlength="100"
          :placeholder="auth.user?.username"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <label :for="`${id}-bio`" :class="labelClass">{{
          t("account.bio")
        }}</label>
        <ElInput
          :id="`${id}-bio`"
          v-model="form.bio"
          type="textarea"
          :autosize="{ minRows: 3, maxRows: 10 }"
          maxlength="2000"
          show-word-limit
        />
      </div>
      <div class="flex flex-col gap-1.5" data-test="profile-visibility">
        <span :class="labelClass">{{ t("sharing.profile.title") }}</span>
        <p class="text-sm text-muted">{{ t("sharing.profile.help") }}</p>
        <VisibilitySelect
          v-model="form.profile_visibility"
          :label="t('sharing.profile.title')"
        />
        <RouterLink
          v-if="auth.user && auth.user.profile_visibility !== 'private'"
          :to="`/u/${auth.user.username}`"
          class="inline-flex items-center self-start text-sm font-semibold text-link pointer-coarse:min-h-11"
        >
          <i class="pi pi-external-link mr-1 text-xs" aria-hidden="true"></i>
          {{ t("sharing.profile.view") }}
        </RouterLink>
      </div>
      <div class="flex flex-col gap-1.5" data-test="profile-recommendations">
        <span class="flex items-center gap-3">
          <ElSwitch :id="`${id}-reco`" v-model="form.accepts_recommendations" />
          <label :for="`${id}-reco`" class="font-semibold">{{
            t("recommendations.settings.accept")
          }}</label>
        </span>
        <p class="text-sm text-muted">
          {{ t("recommendations.settings.help") }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <ElButton
          type="primary"
          native-type="submit"
          :disabled="!dirty"
          :loading="savingProfile || uploading"
          >{{ t("common.save") }}</ElButton
        >
        <!-- L'avatar et le nom se voient déjà dans l'aperçu : rien d'autre ne disait qu'ils n'étaient pas gardés. -->
        <span
          v-if="dirty"
          class="text-sm text-muted"
          data-test="profile-unsaved"
          >{{ t("common.leaveGuard.unsaved") }}</span
        >
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
// Mon profil (P4-0) : nom affiché, présentation, avatar, visibilité, recommandations. Une seule écriture, au bouton :
// la page se garde tant qu'il reste quelque chose à enregistrer.
import { computed, reactive, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { meApi, uploadApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { formSnapshot } from "@/composables/useDirty";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useNotify } from "@/composables/useNotify";
import UserAvatar from "@/components/account/UserAvatar.vue";
import VisibilitySelect from "@/components/sharing/VisibilitySelect.vue";
import type { User } from "@/api/types";

const { t } = useI18n();
const auth = useAuthStore();
const { notifyError, notifySuccess } = useNotify();
const id = useId();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

/** Champs du profil, tels que le compte les garde. */
const fieldsOf = (u: User | null) => ({
  display_name: u?.display_name ?? "",
  bio: u?.bio ?? "",
  avatar: u?.avatar ?? "",
  profile_visibility: u?.profile_visibility ?? "private",
  accepts_recommendations: u?.accepts_recommendations ?? true,
});
const form = reactive(fieldsOf(auth.user));
const differsFrom = (u: User | null) =>
  formSnapshot(form) !== formSnapshot(fieldsOf(u));
/** Sans compte (déconnexion), il n'y a plus rien à enregistrer. */
const dirty = computed(() => !!auth.user && differsFrom(auth.user));
// Le compte est relu après un changement de mot de passe ou d'adresse : une saisie en cours reste.
watch(
  () => auth.user,
  (u, before) => {
    if (u?.id !== before?.id || !differsFrom(before ?? null))
      Object.assign(form, fieldsOf(u));
  },
);

/** Aperçu de l'avatar et du nom avant l'enregistrement. */
const preview = computed(() => ({
  username: auth.user?.username ?? "",
  display_name: form.display_name,
  avatar: form.avatar,
}));

const uploading = ref(false);
const avatarInput = ref<HTMLInputElement | null>(null);
async function uploadAvatar(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  uploading.value = true;
  try {
    form.avatar = (await uploadApi.upload(file)).url;
  } catch (e) {
    notifyError(e);
  } finally {
    uploading.value = false;
  }
}

useLeaveGuard(() => dirty.value || uploading.value);

const savingProfile = ref(false);
async function saveProfile() {
  savingProfile.value = true;
  const sent = formSnapshot(form);
  try {
    const canInvite = auth.user?.can_invite;
    const saved = await meApi.updateProfile({
      ...form,
      display_name: form.display_name.trim(),
      bio: form.bio.trim(),
    });
    saved.can_invite = canInvite;
    // Les champs restent ouverts pendant l'envoi : ce qui s'y est saisi reste, à enregistrer (audit Q-060).
    const untouched = formSnapshot(form) === sent;
    auth.user = saved;
    if (untouched) Object.assign(form, fieldsOf(saved));
    notifySuccess(t("account.profile.saved"));
  } catch (e) {
    notifyError(e);
  } finally {
    savingProfile.value = false;
  }
}
</script>
