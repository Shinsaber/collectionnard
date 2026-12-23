// Regroupement d'une collection par parent (version 1.0, lot 6) : choix possibles et choix courant. Celui du lecteur
// (`choice`, "" = aucun) l'emporte sur celui de la collection ; un choix qui ne regroupe plus rien donne la liste simple.
import { computed, ref, type Ref } from "vue";
import type { ItemType } from "@/api/types";
import { NO_GROUP, type GroupLoader } from "@/lib/grouping";

export function useGrouping(load: GroupLoader, choice: Ref<string>) {
  const options = ref<ItemType[]>([]);
  const byDefault = ref<string | null>(null);

  /** Type des parents, `undefined` = liste simple. */
  const current = computed(() =>
    options.value.find((o) => o.id === (choice.value || byDefault.value)),
  );
  /** Valeur du sélecteur : un type, ou `NO_GROUP`. */
  const selected = computed({
    get: () => current.value?.id ?? NO_GROUP,
    set: (id: string) => {
      choice.value = id === (byDefault.value ?? NO_GROUP) ? "" : id;
    },
  });

  /** Relit les choix possibles et le défaut de la collection. */
  async function refresh() {
    const res = await load({ per_page: 1 });
    options.value = res.options;
    byDefault.value = res.group_by;
  }

  return { options, current, selected, refresh };
}
