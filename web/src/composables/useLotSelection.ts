// Sélection de plusieurs lots d'une collection (version 1.0, lot 5) : gardée d'une page et d'une recherche à l'autre,
// vidée en quittant la sélection et après chaque action.
import { computed, reactive, ref } from "vue";
import type { CollectionItem } from "@/api/types";

export function useLotSelection() {
  const active = ref(false);
  const lots = ref(new Map<string, CollectionItem>());
  const count = computed(() => lots.value.size);

  const has = (id: string) => lots.value.has(id);
  function toggle(lot: CollectionItem) {
    if (!lots.value.delete(lot.id)) lots.value.set(lot.id, lot);
  }
  /** Coche tous les lots de la page, ou les décoche s'ils le sont déjà tous. */
  function togglePage(page: CollectionItem[]) {
    const all = page.every((l) => has(l.id));
    for (const l of page)
      if (all) lots.value.delete(l.id);
      else lots.value.set(l.id, l);
  }
  function clear() {
    lots.value.clear();
  }
  function setActive(on: boolean) {
    active.value = on;
    if (!on) clear();
  }

  return reactive({
    active,
    lots,
    count,
    has,
    toggle,
    togglePage,
    clear,
    setActive,
  });
}

export type LotSelection = ReturnType<typeof useLotSelection>;
