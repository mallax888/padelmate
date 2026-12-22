// Dead taps on the inner screens (an opened booking, a game chat, a tournament and its live and score screens, a league,
// a player profile, the rain options, Club settings panels): tap each button and look for any response. Same rules as
// dead-taps.mjs; run on the test database only.
import { chromium, devices, open, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const one = q => sql(q).split('\n').find(l => /\S/.test(l)) ?? ''
const post = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return r.json().catch(() => ({})) }, [url, body])
const b = await chromium.launch()
const today = one(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const day = n => one(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
// Set-up: a live Americano and a league, as the owner.
const o = await open(b, 'owner'); const op = o.page
sql(`delete from tournaments where name = 'Inner Check'`); sql(`delete from leagues where name = 'Inner Check League'`)
const t = await post(op, '/api/tournaments', { name: 'Inner Check', format: 'americano', venueSlug: 'auckland-takapuna', date: today, courtIds: ['tak-1', 'tak-2'], pointsToWin: 21, totalRounds: 3,
  settings: { scoring: 'both', live: true }, playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'] })
await post(op, '/api/tournaments/generate', { tournamentId: t.id })
const match = one(`select m.id from tournament_matches m join tournament_players p on p.id in (m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id) where m.tournament_id = '${t.id}' and p.player_id = '${PEOPLE.alice.id}' limit 1`)
const courts = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name`).split('\n').filter(Boolean)
const dow = n => new Date(day(n) + 'T12:00:00Z').getUTCDay()
const lg = await post(op, '/api/leagues', { venueSlug: 'auckland-takapuna', name: 'Inner Check League', night: dow(3), startTime: '18:00', endTime: '21:00', startsOn: day(3), divisionSize: 4, entry: 0, courtIds: courts.slice(0, 2) })
await o.ctx.close()
const booking = one(`select id from bookings where user_id = '${PEOPLE.alice.id}' and status <> 'cancelled' and date >= '${today}' order by date limit 1`)
const SKIP = /log ?out|sign out|delete|cancel (this|my|the)? ?booking|cancel tournament|cancel the|remove|end (the )?tournament|finish|leave/i
const PAGES = {
  alice: [
    ['/mybookings', async p => { await p.locator('[data-testid=booking-row]').first().click().catch(() => {}); await p.waitForTimeout(600) }, 'opened booking'],
    [`/chat/${booking}`], [`/rain/${booking}`], [`/tournaments/${t.id}`], [`/tournaments/${t.id}/live`], [`/tournaments/${t.id}/score/${match}`],
    ...(lg?.id ? [[`/leagues/${lg.id}`]] : []), [`/players/${PEOPLE.ben.id}`], [`/players/${PEOPLE.alice.id}`],
  ],
  owner: [
    [`/tournaments/${t.id}`], [`/tournaments/${t.id}/live`], ...(lg?.id ? [[`/leagues/${lg.id}`]] : []),
    ['/admin/setup', async p => { await p.locator('main button').first().click().catch(() => {}); await p.waitForTimeout(600) }, 'first settings panel'],
    ['/admin/today', async p => { await p.locator('[data-testid=booking-card], [data-testid=today-booking]').first().click().catch(() => {}); await p.waitForTimeout(600) }, 'booking on Today'],
    ['/players?seg=members'], [`/players/${PEOPLE.alice.id}`],
  ],
}
const probe = () => { window.__muts = 0; new MutationObserver(l => { window.__muts += l.length }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }) }
const label = el => el.evaluate(e => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || e.getAttribute('data-testid') || '').trim().replace(/\s+/g, ' ').slice(0, 60))
const dead = [], greyed = []
for (const [who, pages] of Object.entries(PAGES)) {
  const s = await open(b, who, devices['iPhone SE']); const p = s.page
  if (who === 'owner') await s.ctx.addCookies([{ name: 'pc_view', value: 'owner', url: BASE }])
  for (const [path, prep, what] of pages) {
    const sel = ':is(main button, main [role=button], main a:not([href]), main a[href="#"], [role=dialog] button):visible:not([aria-pressed=true]):not([aria-selected=true]):not([aria-current])'
    const load = async () => { await p.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {}); await p.waitForTimeout(700); if (prep) await prep(p) }
    await load()
    const n = Math.min(await p.locator(sel).count(), 40)
    const labels = []
    for (let i = 0; i < n; i++) { const el = p.locator(sel).nth(i); labels.push(await label(el)); if (await el.evaluate(e => e.disabled === true).catch(() => false)) greyed.push(`${who} ${path}${what ? ` (${what})` : ''} · "${labels[i]}"`) }
    for (let i = 0; i < n; i++) {
      if (SKIP.test(labels[i])) continue
      await load()
      const el = p.locator(sel).nth(i)
      if (!(await el.count()) || (await label(el)) !== labels[i] || await el.evaluate(e => e.disabled === true).catch(() => true)) continue
      await el.evaluate(e => e.scrollIntoView({ block: 'center' })).catch(() => {})
      await p.evaluate(probe)
      const before = p.url(); let popped = false, dialog = false, download = false
      const onPage = () => { popped = true }, onDialog = d => { dialog = true; d.dismiss().catch(() => {}) }, onDl = () => { download = true }
      s.ctx.on('page', onPage); p.on('dialog', onDialog); p.on('download', onDl)
      await el.click({ timeout: 3000 }).catch(async () => { await el.click({ timeout: 2000, force: true }).catch(() => {}) })
      await p.waitForTimeout(1500)
      const muts = await p.evaluate(() => window.__muts ?? 0).catch(() => 1)
      s.ctx.off('page', onPage); p.off('dialog', onDialog); p.off('download', onDl)
      for (const pg of s.ctx.pages()) if (pg !== p) await pg.close().catch(() => {})
      if (p.url() === before && !popped && !dialog && !download && muts === 0) dead.push(`${who} ${path}${what ? ` (${what})` : ''} · "${labels[i]}"`)
    }
    console.log(`checked ${who} ${path}${what ? ` (${what})` : ''}: ${n} buttons`)
  }
  await s.ctx.close()
}
console.log(`\nDEAD TAPS (${dead.length})`); dead.forEach(d => console.log('  ' + d))
console.log(`\nGREYED OUT, NO REASON (${greyed.length})`); greyed.forEach(d => console.log('  ' + d))
await b.close()
