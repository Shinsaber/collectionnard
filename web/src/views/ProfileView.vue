<template>
  <div class="flex max-w-3xl flex-col gap-6">
    <PageHeader :title="t('account.profile.title')">
      <template #subtitle>
        <p class="text-[15px] text-muted">
          {{
            t("account.profile.subtitle", {
              username: auth.user?.username ?? "",
              email: auth.user?.email ?? "",
            })
          }}
        </p>
      </template>
    </PageHeader>

    <section
      class="flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-card"
      data-test="my-reviews"
    >
      <h2 class="text-lg font-extrabold tracking-tight">
        {{ t("reviews.myReviews") }}
      </h2>
      <ReviewUserList
        :fetch="reviewApi.listMine"
        :empty-text="t('reviews.noMyReviews')"
        show-visibility
      />
    </section>

    <!-- Profil -->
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
            <ElButton v-if="avatar" text @click="avatar = ''">{{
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
            v-model="displayName"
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
            v-model="bio"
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
            v-model="profileVisibility"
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
            <ElSwitch :id="`${id}-reco`" v-model="acceptsRecommendations" />
            <label :for="`${id}-reco`" class="font-semibold">{{
              t("recommendations.settings.accept")
            }}</label>
          </span>
          <p class="text-sm text-muted">
            {{ t("recommendations.settings.help") }}
          </p>
        </div>
        <ElButton
          type="primary"
          native-type="submit"
          class="self-start"
          :loading="savingProfile || uploading"
          >{{ t("common.save") }}</ElButton
        >
      </form>
    </section>

    <!-- Mot de passe -->
    <section class="flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-card">
      <h2 class="text-lg font-extrabold tracking-tight">
        {{ t("account.password.title") }}
      </h2>
      <form
        :key="passwordKey"
        class="flex max-w-sm flex-col gap-4"
        @submit.prevent="savePassword"
      >
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-current`" :class="labelClass">{{
            t("account.password.current")
          }}</label>
          <ElInput
            :id="`${id}-current`"
            v-model="current"
            size="large"
            type="password"
            show-password
            autocomplete="current-password"
          />
        </div>
        <PasswordFields v-model="next" />
        <ElButton
          type="primary"
          native-type="submit"
          class="self-start"
          :loading="savingPassword"
          :disabled="!current || !next"
          >{{ t("account.password.submit") }}</ElButton
        >
      </form>
    </section>

    <BlocksCard />

    <MyDataCard />

    <InvitationsCard v-if="auth.user?.can_invite" :admin="auth.isAdmin" />
  </div>
</template>

<script setup lang="ts">
// Mon profil (P4-0) : nom affiché, présentation, avatar ; mot de passe ; mes données (export, e-mail, suppression du
// compte, Phase 8) ; invitations si permises.
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { meApi, reviewApi, uploadApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useNotify } from "@/composables/useNotify";
import PageHeader from "@/components/common/PageHeader.vue";
import BlocksCard from "@/components/account/BlocksCard.vue";
import MyDataCard from "@/components/account/MyDataCard.vue";
import InvitationsCard from "@/components/account/InvitationsCard.vue";
import PasswordFields from "@/components/account/PasswordFields.vue";
import UserAvatar from "@/components/account/UserAvatar.vue";
import VisibilitySelect from "@/components/sharing/VisibilitySelect.vue";
import ReviewUserList from "@/components/review/ReviewUserList.vue";
import type { Visibility } from "@/api/types";

const { t } = useI18n();
const auth = useAuthStore();
const { notifyError, notifySuccess } = useNotify();
const id = useId();
const labelClass = "font-mono text-[11px] uppercase tracking-wider text-muted";

const displayName = ref("");
const bio = ref("");
const avatar = ref("");
const profileVisibility = ref<Visibility>("private");
const acceptsRecommendations = ref(true);
watch(
  () => auth.user,
  (u) => {
    displayName.value = u?.display_name ?? "";
    bio.value = u?.bio ?? "";
    avatar.value = u?.avatar ?? "";
    profileVisibility.value = u?.profile_visibility ?? "private";
    acceptsRecommendations.value = u?.accepts_recommendations ?? true;
  },
  { immediate: true },
);
/** Aperçu de l'avatar et du nom avant l'enregistrement. */
const preview = computed(() => ({
  username: auth.user?.username ?? "",
  display_name: displayName.value,
  avatar: avatar.value,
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
    avatar.value = (await uploadApi.upload(file)).url;
  } catch (e) {
    notifyError(e);
  } finally {
    uploading.value = false;
  }
}

const savingProfile = ref(false);
async function saveProfile() {
  savingProfile.value = true;
  try {
    const canInvite = auth.user?.can_invite;
    auth.user = await meApi.updateProfile({
      display_name: displayName.value.trim(),
      bio: bio.value.trim(),
      avatar: avatar.value,
      profile_visibility: profileVisibility.value,
      accepts_recommendations: acceptsRecommendations.value,
    });
    auth.user.can_invite = canInvite;
    notifySuccess(t("account.profile.saved"));
  } catch (e) {
    notifyError(e);
  } finally {
    savingProfile.value = false;
  }
}

const current = ref("");
const next = ref("");
/** Change après un enregistrement : le formulaire (et ses deux saisies) repart à vide. */
const passwordKey = ref(0);
const savingPassword = ref(false);
async function savePassword() {
  savingPassword.value = true;
  try {
    await auth.changePassword({
      current_password: current.value,
      new_password: next.value,
    });
    current.value = "";
    next.value = "";
    passwordKey.value++;
    notifySuccess(t("account.password.saved"));
  } catch (e) {
    notifyError(e);
  } finally {
    savingPassword.value = false;
  }
}
</script>
