<template>
  <ElDropdown trigger="click" @command="onCommand">
    <button
      type="button"
      class="flex h-11 items-center gap-2 rounded-[10px] bg-soft px-4 text-[15px] font-semibold text-ink"
      :aria-label="t('items.detail.moreActions')"
      data-test="item-more"
    >
      <span class="max-sm:hidden">{{ t("items.detail.more") }}</span>
      <!-- Les classes responsives sur un <span> : la feuille de primeicons force le display des <i>. -->
      <span class="max-sm:hidden" aria-hidden="true"
        ><i class="pi pi-chevron-down text-xs"></i
      ></span>
      <span class="sm:hidden" aria-hidden="true"
        ><i class="pi pi-ellipsis-h"></i
      ></span>
    </button>
    <template #dropdown>
      <ElDropdownMenu>
        <ElDropdownItem command="edit" data-test="more-edit">
          <i class="pi pi-pencil mr-2" aria-hidden="true"></i>
          {{
            auth.canEditCatalog
              ? t("items.detail.editItem")
              : t("proposals.suggest")
          }}
        </ElDropdownItem>
        <ElDropdownItem command="related">
          <i class="pi pi-list mr-2" aria-hidden="true"></i>
          {{ t("items.search.relatedItems") }}
        </ElDropdownItem>
        <ElDropdownItem command="graph">
          <NavIcon name="graph" :size="16" class="mr-2" />
          {{ t("items.detail.graph") }}
        </ElDropdownItem>
        <ElDropdownItem command="recommend" data-test="more-recommend">
          <NavIcon name="recommendations" :size="16" class="mr-2" />
          {{ t("recommendations.send.action") }}
        </ElDropdownItem>
        <ElDropdownItem
          v-if="!auth.isAdmin"
          command="report"
          divided
          data-test="more-report"
        >
          <i class="pi pi-flag mr-2" aria-hidden="true"></i>
          {{ t("proposals.report.title") }}
        </ElDropdownItem>
        <ElDropdownItem v-else command="merge" divided data-test="more-merge">
          <i class="pi pi-clone mr-2" aria-hidden="true"></i>
          {{ t("merge.action") }}
        </ElDropdownItem>
        <ElDropdownItem
          v-if="auth.isAdmin"
          command="delete"
          class="text-danger!"
          data-test="more-delete"
        >
          <i class="pi pi-trash mr-2" aria-hidden="true"></i>
          {{ t("items.detail.deleteItem") }}
        </ElDropdownItem>
      </ElDropdownMenu>
    </template>
  </ElDropdown>
  <TextProposalDialog
    v-model:visible="reportOpen"
    kind="report"
    :item-id="itemId"
    :item-label="itemLabel"
  />
  <RecommendDialog v-model:visible="recommendOpen" :item-id="itemId" />
  <ItemMergeDialog
    v-if="auth.isAdmin"
    v-model:visible="mergeOpen"
    :item-id="itemId"
    @merged="onMerged"
  />
</template>

<script setup lang="ts">
// Menu « Plus » d'une fiche : modifier (ou suggérer une correction pour un membre, P4-3b),
// items liés, graphe, recommander à un membre (I-4), signaler (P4-3c ; l'admin corrige ou supprime lui-même,
// et fusionne un doublon, version 1.0 lot 7).
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useItemDelete } from "@/composables/useItemDelete";
import { useAuthStore } from "@/stores/auth";
import NavIcon from "@/components/layout/NavIcon.vue";
import TextProposalDialog from "@/components/proposals/TextProposalDialog.vue";
import ItemMergeDialog from "./ItemMergeDialog.vue";
import RecommendDialog from "./RecommendDialog.vue";

const props = defineProps<{ itemId: string; itemLabel: string }>();
const emit = defineEmits<{ edit: []; merged: [] }>();
const { t } = useI18n();
const auth = useAuthStore();
const router = useRouter();
const deleteItem = useItemDelete();
const reportOpen = ref(false);
const recommendOpen = ref(false);
const mergeOpen = ref(false);

/** Fiche gardée : relue si c'est celle-ci, sinon ouverte à la place de celle qui n'existe plus. */
function onMerged(keptId: string) {
  if (keptId === props.itemId) emit("merged");
  else router.replace(`/items/${keptId}`);
}

/** La fiche n'existe plus : le catalogue la remplace dans l'historique. */
async function remove() {
  if (await deleteItem(props.itemId, props.itemLabel)) router.replace("/items");
}

function onCommand(
  cmd:
    "edit" | "related" | "graph" | "recommend" | "report" | "merge" | "delete",
) {
  if (cmd === "edit") emit("edit");
  else if (cmd === "recommend") recommendOpen.value = true;
  else if (cmd === "merge") mergeOpen.value = true;
  else if (cmd === "delete") remove();
  else if (cmd === "related")
    router.push({ path: "/items", query: { related_to: props.itemId } });
  else if (cmd === "graph") router.push(`/items/${props.itemId}/graph`);
  else reportOpen.value = true;
}
</script>
