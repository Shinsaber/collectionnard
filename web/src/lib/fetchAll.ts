// Liste entière d'un listing paginé, pour un choix ou un filtre fait dans le navigateur : le serveur rend 100 lignes au
// plus, et une demande sans page suivante coupait la liste sans le dire (audit Q-058).
import type { PaginatedResponse, PaginationParams } from "@/api/types";

/** Lignes d'une page : le maximum du serveur. */
const PER_PAGE = 100;

export type ListFn<T> = (
  params: PaginationParams,
) => Promise<PaginatedResponse<T>>;

/** Lit toutes les pages, l'une après l'autre. */
export async function fetchAll<T>(list: ListFn<T>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const res = await list({ page, per_page: PER_PAGE });
    out.push(...res.data);
    if (page >= (res.total_pages ?? 1) || res.data.length === 0) return out;
  }
}
