// Choosing your own court when you book. Courts are always shown in number order. Pure, so it is tested without a browser.

export type NamedCourt = { name: string }

// "Court 3" -> 3. A court with no number in its name has none.
export function courtNumber(name: string): number | null {
  const m = name.match(/(\d+)/)
  return m ? Number(m[1]) : null
}

// Number order: Court 2 before Court 10, and names without a number after the numbered ones.
export function sortCourts<C extends NamedCourt>(courts: C[]): C[] {
  return [...courts].sort((a, b) => {
    const na = courtNumber(a.name), nb = courtNumber(b.name)
    if (na !== null && nb !== null && na !== nb) return na - nb
    if (na !== null && nb === null) return -1
    if (na === null && nb !== null) return 1
    return a.name.localeCompare(b.name, undefined, { numeric: true })
  })
}
