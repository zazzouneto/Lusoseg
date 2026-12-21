/** O Supabase devolve no máximo 1000 linhas por pedido; acima disso é preciso pedir por páginas. */
export const PAGE_SIZE = 1000

interface PageResult<T> {
  data: T[] | null
  error: unknown
}

/**
 * Lê todas as linhas de uma consulta, página a página. A consulta tem de ter uma ordem
 * estável (terminar numa coluna única), senão as páginas podem repetir ou saltar linhas.
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<{ data: T[]; error: unknown }> {
  const data: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const r = await page(from, from + PAGE_SIZE - 1)
    if (r.error) return { data, error: r.error }
    data.push(...(r.data ?? []))
    if ((r.data?.length ?? 0) < PAGE_SIZE) return { data, error: null }
  }
}
