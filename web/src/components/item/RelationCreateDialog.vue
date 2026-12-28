<template>
  <ElDialog
    :model-value="visible"
    :title="t('items.relationCreate.title')"
    width="34rem"
    :before-close="guard.beforeClose"
    @update:model-value="$emit('update:visible', $event)"
  >
    <div class="flex flex-col gap-4">
      <!-- Sans les types, la liste vide ferait croire qu'aucune relation n'est possible (audit C-030). -->
      <LoadError
        v-if="typesError"
        inset
        :error="typesError"
        @retry="loadTypes"
      />
      <div v-else class="flex flex-col gap-1">
        <label
          for="relation-type-select"
          class="text-sm font-medium text-ink"
          >{{ t("items.relationCreate.relationType") }}</label
        >
        <ElSelect
          id="relation-type-select"
          v-model="relationTypeId"
          :placeholder="t('items.relationCreate.chooseType')"
          @change="onRelationTypeChange"
        >
          <ElOption
            v-for="rt in availableRelationTypes"
            :key="rt.id"
            :label="typeTitle(rt, lang)"
            :value="rt.id"
          />
        </ElSelect>
      </div>

      <div v-if="relationTypeId" class="flex flex-col gap-1">
        <label
          for="relation-direction-select"
          class="text-sm font-medium text-ink"
          >{{ t("items.relationCreate.direction") }}</label
        >
        <ElSelect
          id="relation-direction-select"
          v-model="direction"
          @change="loadCandidates('')"
        >
          <ElOption
            v-for="o in directionOptions"
            :key="o.value"
            :label="o.label"
            :value="o.value"
          />
        </ElSelect>
      </div>

      <div v-if="relationTypeId" class="flex flex-col gap-1">
        <label
          for="relation-item-select"
          class="text-sm font-medium text-ink"
          >{{ t("items.relationCreate.linkedItem") }}</label
        >
        <ElSelect
          id="relation-item-select"
          v-model="targetItemId"
          filterable
          remote
          :remote-method="loadCandidates"
          :loading="searching"
          :placeholder="t('items.relationCreate.selectItem')"
        >
          <ElOption
            v-for="c in candidates"
            :key="c.id"
            :label="c._label"
            :value="c.id"
          >
            <div class="flex items-center gap-2">
              <ElTag size="small" type="info">{{
                typeTitle(c.item_type, lang) || "?"
              }}</ElTag>
              <span>{{ c._label }}</span>
            </div>
          </ElOption>
        </ElSelect>
      </div>

      <div v-if="hasFields">
        <span class="text-sm font-medium text-ink mb-2 block">{{
          t("items.relationCreate.attributes")
        }}</span>
        <DynamicForm
          ref="formRef"
          :schema="schema!"
          :model-value="attrs"
          @update:model-value="attrs = $event"
        />
      </div>
    </div>

    <template #footer>
      <ElButton text @click="guard.close()">{{ t("common.cancel") }}</ElButton>
      <ElButton
        type="primary"
        :disabled="!relationTypeId || !targetItemId"
        :loading="saving"
        @click="submit"
      >
        <i class="pi pi-plus mr-2" aria-hidden="true"></i>
        {{ t("common.create") }}
      </ElButton>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { itemApi, relationApi } from "@/api/client";
import { useLang } from "@/composables/useLang";
import { useLatest } from "@/composables/useLatest";
import { useLoad } from "@/composables/useLoad";
import { useCloseGuard } from "@/composables/useCloseGuard";
import { useNotify } from "@/composables/useNotify";
import { useMetaTypes } from "@/stores/metaTypes";
import { nextRankFrom } from "@/composables/useNextRank";
import { itemLabel, sortKeys, typeTitle } from "@/lib/schema";
import DynamicForm from "@/components/common/DynamicForm.vue";
import LoadError from "@/components/common/LoadError.vue";
import type { Item, ItemRelation } from "@/api/types";

type Direction = "source" | "target";

const props = defineProps<{
  visible: boolean;
  item: Item;
  /** Relations existantes de l'item (pour exclure les items déjà liés). */
  relations: ItemRelation[];
}>();

const emit = defineEmits<{
  "update:visible": [value: boolean];
  created: [];
}>();

const { t } = useI18n();
const { lang } = useLang();
const { notifyError, notifySuccess } = useNotify();
const metaTypes = useMetaTypes();

const relationTypeId = ref<string | null>(null);
const direction = ref<Direction>("source");
const targetItemId = ref<string | null>(null);
const attrs = ref<Record<string, unknown>>({});

// Une saisie perdue à la fermeture (croix, « Annuler », retour du navigateur) se confirme.
const guard = useCloseGuard(
  () =>
    !!targetItemId.value ||
    Object.entries(attrs.value).some(([k, v]) => v !== suggested[k]),
  () => emit("update:visible", false),
);
const candidates = ref<(Item & { _label: string })[]>([]);
const searching = ref(false);
const saving = ref(false);
const formRef = ref<InstanceType<typeof DynamicForm> | null>(null);

const availableRelationTypes = computed(() => {
  const typeId = props.item.item_type_id;
  return metaTypes.relationTypes.filter(
    (rt) =>
      rt.source_item_type_ids?.includes(typeId) ||
      rt.target_item_type_ids?.includes(typeId),
  );
});

const relationType = computed(() =>
  metaTypes.relationTypes.find((r) => r.id === relationTypeId.value),
);

const directionOptions = computed(() => {
  const rt = relationType.value;
  if (!rt) return [];
  const typeId = props.item.item_type_id;
  const opts: { label: string; value: Direction }[] = [];
  if (rt.source_item_type_ids?.includes(typeId))
    opts.push({ label: t("items.relationCreate.outgoing"), value: "source" });
  if (rt.target_item_type_ids?.includes(typeId))
    opts.push({ label: t("items.relationCreate.incoming"), value: "target" });
  return opts;
});

const schema = computed(
  () =>
    (relationType.value?.attributes_schema as Record<string, unknown>) ?? null,
);
const hasFields = computed(
  () => !!schema.value && Object.keys(schema.value.properties ?? {}).length > 0,
);

const { error: typesError, load: loadTypes } = useLoad(() =>
  metaTypes.loadRelationTypes(),
);
const beginSearch = useLatest();

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    relationTypeId.value = null;
    targetItemId.value = null;
    direction.value = "source";
    attrs.value = {};
    suggested = {};
    candidates.value = [];
    beginSearch(); // la recherche d'avant ne revient pas
    searching.value = false;
    loadTypes();
  },
);

function onRelationTypeChange() {
  targetItemId.value = null;
  attrs.value = {};
  suggested = {};
  candidates.value = [];
  const first = directionOptions.value[0];
  direction.value =
    directionOptions.value.length === 1 && first ? first.value : "source";
  loadCandidates("");
}

/** Rang proposé, tant que la saisie ne l'a pas changé. */
let suggested: Record<string, number> = {};

// La source connue, propose le rang suivant de ses relations (lib `x-sort`), sans toucher à un rang saisi.
watch([relationType, direction, targetItemId], async ([rt, dir, target]) => {
  const source = dir === "source" ? props.item.id : target;
  if (!rt || !source) return;
  let next: Record<string, number>;
  try {
    next = await nextRankFrom(source, rt);
  } catch {
    return; // une aide à la saisie : sans elle, le rang se saisit à la main
  }
  const stale =
    relationType.value !== rt ||
    direction.value !== dir ||
    (dir === "target" && targetItemId.value !== target);
  const typed = sortKeys(rt.attributes_schema).some(
    (k) => attrs.value[k] !== undefined && attrs.value[k] !== suggested[k],
  );
  if (stale || typed) return;
  const rest = Object.fromEntries(
    Object.entries(attrs.value).filter(([k]) => !(k in suggested)),
  );
  suggested = next;
  attrs.value = { ...rest, ...next };
});

/** Items de « l'autre côté » de la relation, hors item courant et items déjà liés. */
async function loadCandidates(search: string) {
  const isLast = beginSearch(); // type, sens ou texte changé : la recherche en cours est dépassée (audit Q-040)
  searching.value = false;
  const rt = relationType.value;
  if (!rt) return;
  const linkedTypeIds =
    direction.value === "source"
      ? rt.target_item_type_ids
      : rt.source_item_type_ids;
  if (!linkedTypeIds?.length) return;
  searching.value = true;
  try {
    const responses = await Promise.all(
      linkedTypeIds.map((tid) =>
        itemApi.list({
          item_type_id: tid,
          search: search || undefined,
          per_page: 50,
        }),
      ),
    );
    if (!isLast()) return;
    const alreadyLinked = new Set(
      props.relations
        .filter((r) => r.relation_type_id === rt.id)
        .map((r) =>
          direction.value === "source" ? r.target_item_id : r.source_item_id,
        ),
    );
    candidates.value = responses
      .flatMap((resp) => resp.data ?? [])
      .filter((i) => i.id !== props.item.id && !alreadyLinked.has(i.id))
      .map((i) => ({ ...i, _label: itemLabel(i, lang.value) }));
  } catch (e) {
    if (isLast()) notifyError(e, t("items.relationCreate.searchFailed"));
  } finally {
    if (isLast()) searching.value = false;
  }
}

async function submit() {
  if (!relationTypeId.value || !targetItemId.value) return;
  if (formRef.value && !formRef.value.validate()) return;
  saving.value = true;
  try {
    const outgoing = direction.value === "source";
    await relationApi.create({
      relation_type_id: relationTypeId.value,
      source_item_id: outgoing ? props.item.id : targetItemId.value,
      target_item_id: outgoing ? targetItemId.value : props.item.id,
      attributes: attrs.value,
    });
    notifySuccess(t("items.relationCreate.created"));
    emit("update:visible", false);
    emit("created");
  } catch (e) {
    notifyError(e);
  } finally {
    saving.value = false;
  }
}
</script>
