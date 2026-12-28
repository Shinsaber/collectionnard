// Demandes concurrentes : seule la dernière a le droit d'écrire son résultat (audit Q-040). Chaque demande prend son
// tour avant d'attendre, et vérifie après chaque attente qu'elle est toujours la dernière :
//
//   const isLast = begin();
//   const res = await api.list(...);
//   if (!isLast()) return;
//
// Prendre un tour sans rien demander abandonne la demande en cours.
export function useLatest(): () => () => boolean {
  let last = 0;
  return () => {
    const call = ++last;
    return () => call === last;
  };
}
