// Save something from a page: null when it worked, otherwise what to tell the person.
export async function save(url: string, body: object): Promise<string | null> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    return res.ok ? null : (d.error ?? 'Could not save.')
  } catch { return 'Could not save. Check your connection and try again.' }
}
