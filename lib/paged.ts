// Every row of a query. The database hands back at most 1,000 rows per request, so a busy club's list has to be asked
// for a page at a time: without this the rows past the first 1,000 (the newest, in a list sorted by date) just vanish.
// Most lists fit in the first page, so it's still one request. The order ends with the row's id, so no row is skipped
// or read twice between pages.
export const PAGE = 1000

export async function allRows<T = any>(query: any): Promise<{ data: T[] | null; error: any }> {
  const data: T[] = [], sorted = query.order('id')
  for (let from = 0; ; from += PAGE) {
    const res = await sorted.range(from, from + PAGE - 1)
    if (res.error) return { data: null, error: res.error }
    data.push(...((res.data ?? []) as T[]))
    if ((res.data ?? []).length < PAGE) return { data, error: null }
  }
}
