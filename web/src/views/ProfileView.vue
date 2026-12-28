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

    <ElTabs v-model="tab" class="tabs-wrap" data-test="profile-tabs">
      <ElTabPane name="profile" :label="t('account.profile.section')">
        <ProfileCard />
      </ElTabPane>
      <ElTabPane name="reviews" :label="t('reviews.myReviews')" lazy>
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
      </ElTabPane>
      <ElTabPane name="security" :label="t('account.profile.security')" lazy>
        <div class="flex flex-col gap-6">
          <PasswordCard />
          <BlocksCard />
        </div>
      </ElTabPane>
      <ElTabPane name="data" :label="t('account.myData.title')" lazy>
        <div class="flex flex-col gap-6">
          <OfflineCopyCard />
          <MyDataCard />
        </div>
      </ElTabPane>
      <ElTabPane
        v-if="auth.user?.can_invite"
        name="invitations"
        :label="t('account.invitations.title')"
        lazy
      >
        <InvitationsCard :admin="auth.isAdmin" />
      </ElTabPane>
    </ElTabs>
  </div>
</template>

<script setup lang="ts">
// Mon profil, en onglets liés à l'URL : profil ; mes avis ; mot de passe et membres bloqués ; mes données (copie hors
// ligne, export, e-mail, suppression du compte, Phase 8) ; invitations si permises.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { reviewApi } from "@/api/client";
import { useAuthStore } from "@/stores/auth";
import { useQueryState } from "@/composables/useQueryState";
import PageHeader from "@/components/common/PageHeader.vue";
import BlocksCard from "@/components/account/BlocksCard.vue";
import InvitationsCard from "@/components/account/InvitationsCard.vue";
import MyDataCard from "@/components/account/MyDataCard.vue";
import PasswordCard from "@/components/account/PasswordCard.vue";
import ProfileCard from "@/components/account/ProfileCard.vue";
import OfflineCopyCard from "@/components/offline/OfflineCopyCard.vue";
import ReviewUserList from "@/components/review/ReviewUserList.vue";

const { t } = useI18n();
const auth = useAuthStore();

const query = useQueryState("tab", "profile");
/** Un onglet inconnu, ou celui des invitations sans le droit d'inviter, mène au profil. */
const tab = computed({
  get: () =>
    ["reviews", "security", "data"].includes(query.value) ||
    (query.value === "invitations" && auth.user?.can_invite)
      ? query.value
      : "profile",
  set: (name) => (query.value = name),
});
</script>
