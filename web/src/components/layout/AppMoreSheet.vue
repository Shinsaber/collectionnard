<template>
  <!-- Feuille « Plus » (mobile) : compte, langue, thème, autres pages et administration. -->
  <ElDrawer
    v-model="open"
    direction="btt"
    size="auto"
    :title="t('layout.account')"
    class="app-sheet"
  >
    <div class="flex flex-col gap-5 pb-[env(safe-area-inset-bottom)]">
      <AppUserCard />
      <!-- Une carte par groupe, une ligne par page : une carte par lien prenait un tiers de place en plus. -->
      <component
        :is="group.titleId ? 'nav' : 'div'"
        v-for="group in groups"
        :key="group.titleId ?? 'pages'"
        :aria-labelledby="group.titleId"
        class="flex flex-col"
        data-test="sheet-group"
      >
        <span
          v-if="group.titleId"
          :id="group.titleId"
          class="label-caps px-1 pb-2"
          >{{ t("layout.adminSection") }}</span
        >
        <NavCard :links="group.links" />
      </component>
    </div>
  </ElDrawer>
</template>

<script setup lang="ts">
import { computed, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import AppUserCard from "./AppUserCard.vue";
import NavCard from "./NavCard.vue";
import { useNavigation } from "./navigation";

const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const route = useRoute();
const { sheetLinks, adminLinks } = useNavigation();
const adminTitleId = useId();
const groups = computed(() =>
  [
    { titleId: undefined, links: sheetLinks.value },
    { titleId: adminTitleId, links: adminLinks.value },
  ].filter((group) => group.links.length > 0),
);

// Une navigation (lien de la feuille ou retour arrière) referme la feuille.
watch(
  () => route.fullPath,
  () => {
    open.value = false;
  },
);
</script>
