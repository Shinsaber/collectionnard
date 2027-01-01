<template>
  <aside
    class="sticky top-0 z-10 flex h-dvh w-56 shrink-0 flex-col gap-3 overflow-y-auto bg-bar px-3 py-4 shadow-side"
  >
    <div class="flex items-center justify-between">
      <RouterLink to="/" class="rounded-md px-1 py-1">
        <AppLogo :size="25" />
      </RouterLink>
      <NotificationBell />
    </div>

    <nav :aria-label="t('layout.mainNav')" class="flex flex-col gap-0.5">
      <RouterLink
        v-for="link in mainLinks"
        :key="link.to"
        :to="link.to"
        :class="[ROW, linkClass(isNavActive(link.to, route.path))]"
        :aria-current="current(link.to)"
      >
        <NavIcon :name="link.icon" :size="18" />
        {{ link.label }}
      </RouterLink>
    </nav>

    <nav
      v-if="adminLinks.length > 0"
      :aria-label="t('layout.adminSection')"
      class="flex flex-col gap-0.5 border-t border-line pt-3"
    >
      <button
        v-if="submenu"
        type="button"
        :class="[ROW, linkClass(inAdmin && !adminOpen)]"
        :aria-expanded="adminOpen"
        :aria-controls="adminId"
        data-test="admin-toggle"
        @click="adminOpen = !adminOpen"
      >
        <NavIcon name="admin" :size="18" />
        <span class="flex-1 text-left">{{ t("layout.adminSection") }}</span>
        <i
          class="pi pi-angle-down text-xs transition-transform"
          :class="{ 'rotate-180': adminOpen }"
          aria-hidden="true"
        ></i>
      </button>
      <div
        v-show="!submenu || adminOpen"
        :id="adminId"
        class="flex flex-col gap-0.5"
        :class="{ 'ml-5 border-l border-line pl-2': submenu }"
      >
        <RouterLink
          v-for="link in adminLinks"
          :key="link.to"
          :to="link.to"
          :class="[ROW, linkClass(isNavActive(link.to, route.path))]"
          :aria-current="current(link.to)"
        >
          <NavIcon v-if="!submenu" :name="link.icon" :size="18" />
          {{ link.label }}
        </RouterLink>
      </div>
    </nav>

    <div class="flex-1"></div>
    <AppUserCard />
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import AppLogo from "./AppLogo.vue";
import NotificationBell from "./NotificationBell.vue";
import AppUserCard from "./AppUserCard.vue";
import NavIcon from "./NavIcon.vue";
import { isNavActive, useNavigation } from "./navigation";

/** Une ligne du menu : basse à la souris, 44 px au toucher. */
const ROW =
  "flex h-9 shrink-0 items-center gap-2.5 rounded-[10px] px-2.5 text-sm transition-colors pointer-coarse:h-11";

const route = useRoute();
const { t } = useI18n();
const { mainLinks, adminLinks } = useNavigation();
const adminId = useId();

/** Un seul lien d'administration (modérateur, contributeur) : un sous-menu le cacherait pour rien. */
const submenu = computed(() => adminLinks.value.length > 1);
const inAdmin = computed(() =>
  adminLinks.value.some((link) => isNavActive(link.to, route.path)),
);
/** Ouvert en entrant dans l'administration, replié en la quittant ; entre les deux, le membre décide. */
const adminOpen = ref(inAdmin.value);
watch(inAdmin, (inside) => {
  adminOpen.value = inside;
});

/** `aria-current` sur les sous-pages aussi (`/collections/:id`) : RouterLink ne le pose que sur la route exacte (audit U-047). */
function current(to: string): "page" | undefined {
  return isNavActive(to, route.path) ? "page" : undefined;
}

function linkClass(active: boolean): string {
  return active
    ? "bg-tint font-bold text-tint-ink shadow-tint"
    : "font-medium text-ink/80 hover:bg-soft hover:text-ink";
}
</script>
