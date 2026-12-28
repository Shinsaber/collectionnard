<template>
  <!-- Rapport d'installation d'un domaine : un type par ligne, avec ce qui lui arrive. -->
  <div class="mt-4 flex flex-col gap-3">
    <!-- Paquets requis non installés : installés d'abord, chacun avec son rapport. -->
    <div
      v-for="r in report.required ?? []"
      :key="r.domain"
      data-test="required-report"
    >
      <p class="text-sm font-semibold">
        {{ t("admin.domains.requiredFirst", { name: nameOf(r.domain) }) }}
      </p>
      <DomainReport :report="r" :name-of="nameOf" />
    </div>
    <p class="text-sm font-semibold">
      {{
        report.from_version
          ? t("admin.domains.reportTitle", {
              from: report.from_version,
              to: report.to_version,
            })
          : t("admin.domains.reportTitleNew", { to: report.to_version })
      }}
      ·
      <span
        v-for="(n, outcome) in counts"
        :key="outcome"
        class="mr-2 font-normal text-muted"
        >{{
          t("common.labelled", {
            label: t(`admin.domains.outcome.${outcome}`),
            value: n,
          })
        }}</span
      >
    </p>
    <div
      v-if="report.errors.length"
      class="rounded-xl bg-soft p-3 text-sm text-danger"
    >
      <p class="mb-1 font-semibold">{{ t("admin.domains.errorsTitle") }}</p>
      <p v-for="(e, i) in report.errors" :key="i">{{ e.message }}</p>
    </div>
    <!-- Autres paquets qui ne se fusionnent plus après celui-ci (audit Q-047). -->
    <div
      v-for="r in report.not_refreshed ?? []"
      :key="r.domain"
      class="rounded-xl bg-soft p-3 text-sm text-danger"
      data-test="not-refreshed"
    >
      <p class="mb-1 font-semibold">
        {{ t("admin.domains.notRefreshed", { name: nameOf(r.domain) }) }}
      </p>
      <p v-for="(e, i) in r.errors" :key="i">{{ e.message }}</p>
    </div>
    <ul class="flex flex-col divide-y divide-line rounded-xl bg-soft">
      <li
        v-for="e in shown"
        :key="e.entity + e.id"
        class="flex flex-col gap-0.5 px-3 py-2 text-sm"
      >
        <div class="flex items-center gap-2">
          <span
            class="rounded-full px-2 py-0.5 font-mono text-xs uppercase"
            :class="badgeClass(e.outcome)"
            >{{ t(`admin.domains.outcome.${e.outcome}`) }}</span
          >
          <span class="font-mono text-[13px]">{{ e.name }}</span>
        </div>
        <span v-if="e.conflicts?.length" class="text-xs text-muted">{{
          t("admin.domains.conflicts", { paths: e.conflicts.join(", ") })
        }}</span>
        <span v-if="e.missing_types?.length" class="text-xs text-muted">{{
          t("admin.domains.missingTypes", { n: e.missing_types.length })
        }}</span>
        <span
          v-for="r in e.removed ?? []"
          :key="r.property"
          class="text-xs text-muted"
          >{{
            t(
              "admin.domains.removed",
              { property: r.property, n: r.instances },
              r.instances,
            )
          }}</span
        >
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { DomainInstallReport, DomainOutcome } from "@/api/types";

defineOptions({ name: "DomainReport" });

const props = withDefaults(
  defineProps<{
    report: DomainInstallReport;
    /** Titre affiché d'un paquet (paquets requis). */
    nameOf?: (id: string) => string;
  }>(),
  { nameOf: (id: string) => id },
);
const { t } = useI18n();

const counts = computed(() => {
  const out: Partial<Record<DomainOutcome, number>> = {};
  for (const e of props.report.entries)
    out[e.outcome] = (out[e.outcome] ?? 0) + 1;
  return out;
});

/** Les types inchangés sans remarque ne sont pas listés (seulement comptés). */
const shown = computed(() =>
  props.report.entries.filter(
    (e) =>
      e.outcome !== "unchanged" ||
      e.conflicts?.length ||
      e.missing_types?.length,
  ),
);

function badgeClass(outcome: DomainOutcome): string {
  switch (outcome) {
    case "created":
    case "updated":
      return "bg-tint text-tint-ink";
    case "merged":
      return "bg-accent text-accent-ink";
    default:
      return "bg-surface text-muted";
  }
}
</script>
