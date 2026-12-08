// Before each build: copy the clubs approved as new (database table new_clubs) into lib/new-clubs.json, so the app
// update knows them everywhere (lib/venues.ts adds them to its list). Reads with the public key: new clubs are public.
// If the database can't be reached, the file is left as it is (the app also tops up from the database as it runs).
import fs from 'node:fs'
const out = new URL('../lib/new-clubs.json', import.meta.url)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!url || !key) { console.log('new-clubs: no database settings, kept lib/new-clubs.json'); process.exit(0) }
try {
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/new_clubs?select=slug,name,country,region,address,courts&order=created_at`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) })
  if (res.status === 404) { console.log('new-clubs: table not there yet (database update 063), kept the file'); process.exit(0) }
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const rows = await res.json()
  if (!Array.isArray(rows)) throw new Error('not a list')
  fs.writeFileSync(out, JSON.stringify(rows, null, 2) + '\n')
  console.log(`new-clubs: ${rows.length} new ${rows.length === 1 ? 'club' : 'clubs'} written`)
} catch (e) {
  console.log(`new-clubs: could not read the database (${e.message}), kept lib/new-clubs.json`)
}
