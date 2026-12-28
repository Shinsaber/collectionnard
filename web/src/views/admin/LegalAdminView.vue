<template>
  <div>
    <!-- Textes légaux de l'instance (Phase 8) : un onglet par texte, publiés par un admin. -->
    <PageHeader :title="t('legal.admin.title')">
      <template #subtitle>
        <p class="max-w-3xl text-sm text-muted">{{ t("legal.admin.intro") }}</p>
      </template>
    </PageHeader>
    <ElTabs v-model="tab" class="tabs-wrap">
      <ElTabPane
        v-for="kind in LEGAL_KINDS"
        :key="kind"
        :name="kind"
        :label="t(`legal.kinds.${kind}`)"
        lazy
      >
        <LegalDocumentEditor
          :kind="kind"
          @dirty="(d: boolean) => (dirty[kind] = d)"
        />
      </ElTabPane>
    </ElTabs>
  </div>
</template>

<script setup lang="ts">
import { reactive } from "vue";
import { useI18n } from "vue-i18n";
import type { LegalKind } from "@/api/types";
import { useLeaveGuard } from "@/composables/useLeaveGuard";
import { useQueryState } from "@/composables/useQueryState";
import { LEGAL_KINDS } from "@/lib/legal";
import PageHeader from "@/components/common/PageHeader.vue";
import LegalDocumentEditor from "@/components/legal/LegalDocumentEditor.vue";

const { t } = useI18n();
const tab = useQueryState<LegalKind>("tab", "legal_notice");
/** Texte modifié et non publié, par onglet. */
const dirty = reactive<Partial<Record<LegalKind, boolean>>>({});

useLeaveGuard(
  () => Object.values(dirty).some(Boolean),
  () => t("legal.admin.leaveConfirm"),
);
</script>
