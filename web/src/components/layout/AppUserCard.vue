<template>
  <div class="card flex flex-col gap-2.5 rounded-xl p-3">
    <!-- Avatar et nom : mènent au profil (P4-0). L'engrenage le dit : sans lui, personne ne pensait à cliquer. -->
    <RouterLink
      to="/profile"
      class="group -m-1.5 flex items-center gap-3 rounded-lg p-1.5 hover:bg-soft"
      :title="t('layout.account')"
      data-test="user-card-profile"
    >
      <UserAvatar :user="auth.user" :size="36" />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-bold">{{
          auth.user?.display_name || auth.user?.username
        }}</span>
        <span class="label-caps">{{
          t(`account.roles.${auth.user?.role ?? "user"}`)
        }}</span>
      </div>
      <i
        class="pi pi-cog shrink-0 text-muted group-hover:text-ink"
        aria-hidden="true"
        data-test="user-card-settings"
      ></i>
    </RouterLink>
    <div class="grid grid-cols-2 gap-1.5" data-test="user-settings">
      <!-- Sélecteur de langue : liste extensible issue du registre `langs` -->
      <ElDropdown trigger="click" class="block!" @command="setLang">
        <button
          type="button"
          class="flex h-9 pointer-coarse:h-11 w-full items-center justify-center gap-1 rounded-lg bg-soft font-mono text-xs font-medium text-ink"
          :title="t('layout.language')"
          :aria-label="`${lang.toUpperCase()}, ${t('common.labelled', { label: t('layout.language'), value: langNames[lang] })}`"
        >
          {{ lang.toUpperCase() }}
          <i class="pi pi-angle-down text-[10px]" aria-hidden="true"></i>
        </button>
        <template #dropdown>
          <ElDropdownMenu>
            <ElDropdownItem
              v-for="l in langs"
              :key="l"
              :command="l"
              :lang="l"
              :class="{ 'font-semibold': l === lang }"
              :aria-current="l === lang ? 'true' : undefined"
            >
              <i
                class="pi pi-check mr-2"
                :class="{ invisible: l !== lang }"
                aria-hidden="true"
              ></i>
              {{ langNames[l] }}
            </ElDropdownItem>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <button
        type="button"
        class="flex h-9 pointer-coarse:h-11 items-center justify-center rounded-lg bg-soft text-ink"
        :title="themeLabel"
        :aria-label="themeLabel"
        @click="toggleTheme"
      >
        <i
          :class="theme === 'dark' ? 'pi pi-sun' : 'pi pi-moon'"
          aria-hidden="true"
        ></i>
      </button>
    </div>
    <!-- Déconnexion libellée, à part des réglages : un toucher qui visait le thème ne déconnecte plus (audit U-015).
         Il remplit le bas de la carte, bord à bord. -->
    <button
      type="button"
      class="-mx-3 -mb-3 flex h-10 items-center justify-center gap-2 rounded-b-xl border-t border-line text-sm font-semibold text-muted -outline-offset-2 hover:bg-soft hover:text-ink pointer-coarse:h-12"
      data-test="logout"
      @click="handleLogout"
    >
      <i class="pi pi-sign-out" aria-hidden="true"></i>
      {{ t("layout.logout") }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { useOfflineStore } from "@/stores/offline";
import { useConfirmDialog } from "@/composables/useConfirmDialog";
import { useNotify } from "@/composables/useNotify";
import { useTheme } from "@/composables/useTheme";
import { useLang } from "@/composables/useLang";
import UserAvatar from "@/components/account/UserAvatar.vue";

const auth = useAuthStore();
const router = useRouter();
const { t } = useI18n();
const { theme, toggle: toggleTheme } = useTheme();
const { lang, setLang, langs, langNames } = useLang();
const { confirm } = useConfirmDialog();
const { notifyWarning } = useNotify();
const offline = useOfflineStore();

const themeLabel = computed(() =>
  theme.value === "dark" ? t("layout.lightMode") : t("layout.darkMode"),
);

async function handleLogout() {
  // Sans réseau, la copie hors ligne est tout ce qui reste consultable, et on ne pourra pas se reconnecter.
  if (
    !offline.reachable &&
    !(await confirm({
      message: t("layout.logoutOffline"),
      confirmText: t("layout.logout"),
      danger: true,
    }))
  )
    return;
  // Quitter la page d'abord : ses requêtes en cours ou relancées par le changement de route
  // partiraient sinon sans jeton (401 affichés après la déconnexion).
  // Départ refusé (saisie non enregistrée) : la session reste ouverte.
  if (await router.push("/login")) return;
  // Sans réseau, la session reste à fermer sur le serveur : rejouée plus tard (audit S-027), et dit.
  if (!(await auth.logout())) notifyWarning(t("layout.logoutPending"));
}
</script>
