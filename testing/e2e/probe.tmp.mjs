// As each person, read every table straight from the database (as the browser could) and list rows that belong to
// someone else: any row whose person columns don't include the reader.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { PEOPLE } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const anon = (fs.readFileSync('../../.env.local', 'utf8').match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=(.*)/) || [])[1]
const tables = sql(`select table_name from information_schema.tables where table_schema='public' order by 1`).split('\n')
const PERSON = /^(user_id|buyer_id|redeemed_by|invited_by|organizer_id|player_id|created_by|id|replaced_user_id|profile_id|owner_id|booker_id|member_id)$/
const ids = Object.values(PEOPLE).map(p => p.id)
for (const who of (process.argv[2] ?? 'cara').split(',')) {
  const tok = await (await fetch('http://localhost:54321/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anon }, body: JSON.stringify({ email: PEOPLE[who].email, password: 'pw12345678' }) })).json()
  const me = PEOPLE[who].id
  console.log(`\n== as ${who}`)
  for (const t of tables) {
    const r = await fetch(`http://localhost:54321/rest/v1/${t}?select=*&limit=500`, { headers: { apikey: anon, authorization: 'Bearer ' + tok.access_token } })
    if (!r.ok) continue
    const rows = await r.json(); if (!Array.isArray(rows) || !rows.length) continue
    const cols = Object.keys(rows[0])
    const personCols = cols.filter(c => PERSON.test(c) && rows.some(x => ids.includes(x[c])))
    const others = personCols.length ? rows.filter(x => personCols.every(c => x[c] !== me) && personCols.some(c => ids.includes(x[c]))) : []
    const sensitive = cols.filter(c => /phone|email|price|amount|cents|stripe|refund|cost|revenue|token|secret|fee|credit/i.test(c))
    console.log(`${t}: ${rows.length} rows${others.length ? `, ${others.length} of other people's` : ''}${sensitive.length ? ` · columns: ${sensitive.join(',')}` : ''}`)
  }
}
