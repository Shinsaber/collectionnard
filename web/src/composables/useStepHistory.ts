import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";

/**
 * Étapes d'une page dans l'historique du navigateur : chacune a son entrée (`?step=<nom>`, la première sans), donc
 * « retour » ramène à la précédente au lieu de quitter la page.
 *
 * L'adresse ne porte que le nom de l'étape. `reachable` dit jusqu'où l'état de la page permet d'aller : après un
 * rechargement, ou quand ce qu'une étape montrait n'est plus à jour, la page s'arrête là et l'adresse suit.
 */
export function useStepHistory(
  names: readonly string[],
  reachable: () => number,
) {
  const route = useRoute();
  const router = useRouter();
  const { path } = route;
  const read = () => Math.max(0, names.indexOf(String(route.query.step)));

  const wanted = ref(read());
  watch(
    () => route.query.step,
    () => {
      // La page qu'on quitte garde son étape jusqu'à disparaître.
      if (route.path === path) wanted.value = read();
    },
  );
  const step = computed(() => Math.min(wanted.value, reachable()));

  const at = (n: number) => {
    const query = { ...route.query };
    if (n > 0) query.step = names[n]!;
    else delete query.step;
    return { path, query };
  };
  const next = (n: number) => router.push(at(n));
  const replace = (n: number) => router.replace(at(n));

  watch(
    () => wanted.value > reachable(),
    (beyond) => {
      if (beyond) void replace(step.value);
    },
    { immediate: true },
  );

  /** Bouton « Retour » de la page : le même chemin que celui du navigateur, sans allonger l'historique. */
  function back() {
    const previous = Math.max(0, step.value - 1);
    const entry: unknown = window.history.state?.back;
    if (
      typeof entry === "string" &&
      entry === router.resolve(at(previous)).fullPath
    )
      router.back();
    else void replace(previous);
  }

  return { step, next, replace, back };
}
