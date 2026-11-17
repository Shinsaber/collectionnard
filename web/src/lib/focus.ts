/**
 * Après le retrait d'un élément d'une liste (décision de modération), le focus passe à celui qui prend sa place, ou
 * au dernier, ou, liste vide, à `fallback` : il ne retombe pas sur `body` (audit U-032). Renvoie l'élément focalisé.
 */
export function focusItem(
  items: ArrayLike<HTMLElement>,
  index: number,
  fallback?: HTMLElement | null,
): HTMLElement | null {
  const target =
    (items.length ? items[Math.min(index, items.length - 1)] : undefined) ??
    fallback ??
    null;
  target?.focus();
  return target;
}
