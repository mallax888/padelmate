// Save something from a page: null when it worked, otherwise what to tell the person.
export async function save(url: string, body: object): Promise<string | null> { return (await saveFor(url, body)).error }

// The same, with what the server answered.
export async function saveFor(url: string, body: object): Promise<{ error: string | null; d: any }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    return { error: res.ok ? null : (d.error ?? 'Could not save.'), d }
  } catch { return { error: 'Could not save. Check your connection and try again.', d: {} } }
}
