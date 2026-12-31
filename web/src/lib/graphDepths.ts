// Ce qu'on voit d'un point de départ dans un graphe pas encore au catalogue (import simulé, proposition).

/** Un lien, du contenant vers le contenu. */
export interface Link {
  from: string;
  to: string;
}

type Reader = (root: string) => Map<string, number>;

/** Profondeur des nœuds vus d'un point de départ : ce qu'il contient (> 0), ce qui le contient (< 0). */
export function depthReader(links: readonly Link[]): Reader {
  const down = new Map<string, string[]>();
  const up = new Map<string, string[]>();
  for (const { from, to } of links) {
    down.set(from, [...(down.get(from) ?? []), to]);
    up.set(to, [...(up.get(to) ?? []), from]);
  }
  return (root) => {
    const depths = new Map([[root, 0]]);
    for (const [side, next] of [
      [1, down],
      [-1, up],
    ] as const) {
      let front = [root];
      for (let depth: number = side; front.length > 0; depth += side) {
        const found: string[] = [];
        for (const near of front)
          for (const far of next.get(near) ?? [])
            if (!depths.has(far)) {
              depths.set(far, depth);
              found.push(far);
            }
        front = found;
      }
    }
    return depths;
  };
}

/** Le candidat d'où l'on en voit le plus ; à égalité, le premier. Aucun sans lien. */
export function widestRoot(
  candidates: readonly string[],
  links: readonly Link[],
): string | undefined {
  const depthsFrom = depthReader(links);
  let best: string | undefined;
  let most = 1;
  for (const key of candidates) {
    const seen = depthsFrom(key).size;
    if (seen > most) [best, most] = [key, seen];
  }
  return best;
}
