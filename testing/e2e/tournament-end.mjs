// Ending a tournament that isn't fully scored: "Needs results" the day after, End tournament (with no scores and
// with some), the ended screens, players told, the shared page, and the job ending one a week after its day.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NAME = 'End Test Mexicano'
const clean = () => sql(`delete from notifications where split_part(type, ':', 1) = 'tournament_ended'; delete from tournaments where name like '${NAME}%'`)
clean()
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const post = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const b = await chromium.launch()
const o = await open(b, 'owner'); const op = o.page
await visit(op, '/tournaments')
const make = async name => {
  const r = await post(op, '/api/tournaments', { name, format: 'mexicano', venueSlug: 'auckland-takapuna', date: day(0), courtIds: ['tak-1', 'tak-2'], pointsToWin: 8, totalRounds: 3,
    playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'] })
  const g = await post(op, '/api/tournaments/generate', { tournamentId: r.j.id })
  return { id: r.j.id, ok: r.s === 200 && g.s === 200 }
}

// 1. The day after, no scores.
const t1 = await make(`${NAME} 1`)
ok('Set-up: a Mexicano with round 1 drawn', t1.ok)
await visit(op, `/tournaments/${t1.id}`)
ok('On the day it says Live, with an End the tournament now link', (await op.innerText('[data-testid=status]')).trim() === 'Live' && await op.isVisible('[data-testid=end-early]'))
sql(`update tournaments set date = '${day(-1)}' where id = '${t1.id}'`)
await visit(op, `/tournaments/${t1.id}`)
ok('The day after it says Needs results', (await op.innerText('[data-testid=status]')).trim() === 'Needs results')
ok('Organiser card: the date, Enter scores and End tournament', /This was on/.test(await op.innerText('[data-testid=needs-results]')) && await op.isVisible('[data-testid=needs-results-score]') && await op.isVisible('[data-testid=end-tournament]'))
const a = await open(b, 'alice', { viewport: { width: 375, height: 667 } })
await visit(a.page, `/tournaments/${t1.id}`)
ok('Players see: waiting for the organiser', await a.page.isVisible('[data-testid=waiting-results]') && await a.page.locator('[data-testid=end-tournament]').count() === 0)
ok('A player cannot end it', (await post(a.page, '/api/tournaments/end', { tournamentId: t1.id })).s === 403)
await visit(op, '/tournaments')
ok('Tournaments list: Needs results', /Needs results/i.test(await op.locator('[data-testid=tournament-row]', { hasText: `${NAME} 1` }).innerText()))
await visit(op, `/tournaments/${t1.id}`)
await op.click('[data-testid=end-tournament]')
ok('Confirm says it will end with no results', await op.isVisible('[data-testid=end-no-scores]'))
await op.click('[data-testid=sheet-cancel]')
ok('Keep it going leaves it as it was', sql(`select status from tournaments where id = '${t1.id}'`) === 'in_progress')
await op.click('[data-testid=end-tournament]'); await op.click('[data-testid=sheet-action]'); await op.waitForTimeout(2000)
ok('Ended: saved, unplayed matches dropped, no results', sql(`select status || ',' || (settings->'ended'->>'scored') || ',' || (select count(*) from tournament_matches where tournament_id = '${t1.id}') from tournaments where id = '${t1.id}'`) === 'completed,0,0')
await op.waitForSelector('[data-testid=no-results]')
ok('Screen: Ended, Ended with no results, Run it again, no champion or leaderboard button', await op.locator('[data-testid=live-links]').count() === 0 && (await op.innerText('[data-testid=status]')).trim() === 'Ended' && /Ended with no results/.test(await op.innerText('[data-testid=progress]')) && await op.isVisible('[data-testid=run-again]') && await op.locator('[data-testid=champion]').count() === 0)
ok('Players were told', Number(sql(`select count(*) from notifications where split_part(type, ':', 1) = 'tournament_ended' and user_id = '${PEOPLE.alice.id}'`)) === 1)
ok('Ending twice is refused', (await post(op, '/api/tournaments/end', { tournamentId: t1.id })).s === 409)
await visit(op, `/t/${t1.id}`)
ok('Shared page: ended with no results (not "check back soon")', /Ended with no results/.test(await op.innerText('[data-testid=shared-empty]')))
await visit(op, '/tournaments')
ok('Tournaments list: Ended', /Ended/.test(await op.locator('[data-testid=tournament-row]', { hasText: `${NAME} 1` }).innerText()))

// 2. Some scores, ended early on the day.
const t2 = await make(`${NAME} 2`)
const m = sql(`select id from tournament_matches where tournament_id = '${t2.id}' order by match_number limit 1`)
ok('One match scored', (await post(op, '/api/tournament-match-score', { matchId: m, team1Score: 6, team2Score: 2 })).s === 200)
await visit(op, `/tournaments/${t2.id}`)
await op.click('[data-testid=end-early]')
ok('Confirm: one unplayed match dropped', /1 unplayed match is dropped/.test(await op.innerText('[data-testid=end-sheet]')) && await op.locator('[data-testid=end-no-scores]').count() === 0)
await op.click('[data-testid=sheet-action]'); await op.waitForSelector('[data-testid=champion]')
ok('Ended early: a winner, marked "Ended early after round 1"', /Ended early after round 1/.test(await op.innerText('[data-testid=champion]')))
await visit(op, `/t/${t2.id}`)
ok('Shared page says Ended early after round 1', /Ended early after round 1/i.test(await op.innerText('[data-testid=shared-title]')), await op.innerText('[data-testid=shared-title]'))

// 3. The job ends one a week after its day, and leaves a recent one alone.
const t3 = await make(`${NAME} 3`), t4 = await make(`${NAME} 4`)
sql(`update tournaments set date = '${day(-8)}' where id = '${t3.id}'; update tournaments set date = '${day(-2)}' where id = '${t4.id}'`)
const job = await fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json())
ok('Job: ended the week-old one', job.tournamentsEnded >= 1 && sql(`select status || ',' || (settings->'ended'->>'auto') from tournaments where id = '${t3.id}'`) === 'completed,true', JSON.stringify(job.tournamentsEnded))
ok('Job: a two-day-old one stays (Needs results)', sql(`select status from tournaments where id = '${t4.id}'`) === 'in_progress')
ok('No page errors', o.errors.length === 0 && a.errors.length === 0, [...o.errors, ...a.errors].join(' | '))
clean()
await done(b)
