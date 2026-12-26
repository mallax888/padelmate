// Americano live scoring: tap scoring with undo, voice scoring (a stand-in microphone), the version check between two
// phones, who may score, confirming, the next round drawn by itself, the live leaderboard, read-outs and the club TV.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NAME = 'Live Americano Test'
sql(`delete from tournaments where name = '${NAME}'`)
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const post = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const get = (page, url) => page.evaluate(async u => (await fetch(u, { cache: 'no-store' })).json(), url)
// A stand-in microphone and speaker: the test decides what is "heard", and records what is "said".
const fakeVoice = () => {
  window.__spoken = []; window.__say = ''
  // Like a real phone: each listen hears what was said since the last one (once), then ends; the app listens again.
  window.__heard = ''; window.__starts = 0
  class FakeSR { start() { window.__starts++; const said = window.__say !== window.__heard ? window.__say : ''; window.__heard = window.__say; if (said) setTimeout(() => this.onresult?.({ results: [[{ transcript: said }]] }), 60); setTimeout(() => this.onend?.(), 150) } stop() { setTimeout(() => this.onend?.(), 10) } }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR
  try { window.speechSynthesis.speak = u => window.__spoken.push(u.text); window.speechSynthesis.cancel = () => {} } catch {}
}

const b = await chromium.launch()
const o = await open(b, 'owner'); const op = o.page
await op.addInitScript(fakeVoice)
let r = await post(op, '/api/tournaments', { name: NAME, format: 'americano', venueSlug: 'auckland-takapuna', date: today, courtIds: ['tak-1', 'tak-2'], pointsToWin: 8, totalRounds: 2,
  settings: { scoring: 'both', live: true, roundMinutes: 15 }, playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'] })
ok('Set-up: an Americano with live scoring', r.s === 200, JSON.stringify(r.j))
const tid = r.j.id
ok('…remembers the scoring choice', sql(`select settings->>'scoring' || ',' || (settings->>'live') from tournaments where id = '${tid}'`) === 'both,true')
r = await post(op, '/api/tournaments/generate', { tournamentId: tid })
ok('Round 1 drawn', r.s === 200 && r.j.round === 1, JSON.stringify(r.j))

const a = await open(b, 'alice', devices['iPhone SE']); const ap = a.page
await ap.addInitScript(fakeVoice)
let st = await get(ap, `/api/tournaments/live?id=${tid}`)
ok('Live state: round 1, two courts, eight players', st.round === 1 && st.courts.length === 2 && st.rows.length === 8)
ok('…names are first name and initial only', st.rows.every(x => /^[A-Z][a-z]+( [A-Z]\.)?$/.test(x.name)), st.rows.map(x => x.name).join(','))
const mineCourt = st.courts.find(c => c.ids.some(i => st.mine.includes(i)))
const otherCourt = st.courts.find(c => c !== mineCourt)
ok("…and knows which court is Alice's", !!mineCourt)

// The tournament page
await visit(ap, `/tournaments/${tid}`)
ok('Tournament page: Follow live, and Score live on her match', await ap.locator('[data-testid=follow-live]').count() === 1 && await ap.locator('[data-testid=score-live]').count() >= 1)
ok("…no Club TV button for a player", await ap.locator('[data-testid=club-tv]').count() === 0)
await visit(op, `/tournaments/${tid}`)
ok('…the club team gets the Club TV screen', await op.locator('[data-testid=club-tv]').count() === 1)

// The date box on New tournament fits the card on an iPhone
const sp = await open(b, 'owner', devices['iPhone SE']); await visit(sp.page, '/tournaments/new')
const fitsDate = await sp.page.evaluate(() => { const d = document.querySelector('[data-testid=tournament-date]'); if (!d) return false; let c = d.parentElement; while (c && getComputedStyle(c).borderTopWidth === '0px') c = c.parentElement; const a = d.getBoundingClientRect(), k = (c ?? document.body).getBoundingClientRect(); return a.right <= k.right + 0.5 && document.documentElement.scrollWidth <= innerWidth })
ok('New tournament: the date box sits inside its card on a small phone', fitsDate)
await sp.ctx.close()

// Tap scoring
await visit(ap, `/tournaments/${tid}/score/${mineCourt.matchId}`)
await ap.locator('[data-testid=tap-1]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Score screen: big tap buttons, round and court', /Round 1 of 2/.test(await ap.locator('[data-testid=score-title]').innerText().catch(() => '')) && await ap.locator('[data-testid=tap-2]').count() === 1)
ok('…fits a small phone', await ap.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
const tapN = async (k, n) => { for (let i = 0; i < n; i++) { await ap.locator(`[data-testid=tap-${k}]`).click(); await ap.waitForFunction(([k, want]) => document.querySelector(`[data-testid=score-${k}]`)?.textContent === String(want) && !document.querySelector(`[data-testid=tap-${k}]`)?.disabled, [k, i + 1 + (k === 1 ? 0 : 0)], { timeout: 5000 }).catch(() => {}) } }
await tapN(1, 5)
for (let i = 0; i < 3; i++) { await ap.locator('[data-testid=tap-2]').click(); await ap.waitForTimeout(350) }
ok('Taps add points: 5 – 3', (await ap.locator('[data-testid=score-1]').innerText()) === '5' && (await ap.locator('[data-testid=score-2]').innerText()) === '3')
ok('…saved live for everyone', sql(`select live_team1 || '-' || live_team2 from tournament_matches where id = '${mineCourt.matchId}'`) === '5-3')
ok('…8 of 8 points: the match is done and asks to confirm', /8 of 8/.test(await ap.locator('[data-testid=score-progress]').innerText()) && await ap.locator('[data-testid=score-confirm]').count() === 1)
await ap.locator('[data-testid=score-undo]').click(); await ap.waitForTimeout(500)
ok('Undo takes the last point off', (await ap.locator('[data-testid=score-2]').innerText()) === '2' && sql(`select live_team2 from tournament_matches where id = '${mineCourt.matchId}'`) === '2')
await ap.locator('[data-testid=tap-2]').click(); await ap.waitForTimeout(500)

// Two phones, one score
const ver = Number(sql(`select live_version from tournament_matches where id = '${mineCourt.matchId}'`))
r = await post(op, '/api/tournaments/live', { matchId: mineCourt.matchId, a: 6, b: 2, version: ver - 1 })
ok('A second phone with an old score is refused, and gets the latest', r.s === 409 && r.j.score?.a === 5 && r.j.version === ver)
r = await post(op, '/api/tournaments/live', { matchId: mineCourt.matchId, a: 9, b: 2, version: ver })
ok('More points than the match has are refused', r.s === 400)
const outsider = ['ben', 'cara'].find(k => !mineCourt.ids.includes(sql(`select id from tournament_players where tournament_id = '${tid}' and player_id = '${PEOPLE[k].id}'`)))
if (outsider) {
  const x = await open(b, outsider)
  r = await post(x.page, '/api/tournaments/live', { matchId: mineCourt.matchId, a: 5, b: 3, version: ver })
  ok("Someone not on that court can't keep its score", r.s === 403)
}

// The club TV, signed out
const tvCtx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const tv = await tvCtx.newPage()
await tv.goto(`${BASE}/t/${tid}/tv`); await tv.locator('[data-testid=live-court]').first().waitFor({ timeout: 10000 }).catch(() => {})
ok('Club TV opens without signing in', await tv.locator('[data-testid=live-tv]').count() === 1 && await tv.locator('[data-testid=live-row]').count() === 8)
ok('…with a Back button', await tv.locator('[data-testid=page-back]').count() === 1)
ok('…showing the live score on the court', (await tv.locator('[data-testid=live-court]').allInnerTexts()).some(t => /\b5\b/.test(t) && /\b3\b/.test(t)))

// Show on a screen: the club team gets a short code; a TV types it at /tv
await visit(op, `/tournaments/${tid}`)
await op.locator('[data-testid=club-tv]').click()
const code = (await op.locator('[data-testid=screen-code]').innerText().catch(() => '')).trim()
ok('Show on a screen: a 6-character code, a QR code and an Open button', /^[0-9A-F]{6}$/.test(code) && await op.locator('[data-testid=screen-qr] svg').count() === 1 && await op.locator('[data-testid=screen-open]').count() === 1, code)
const tv2 = await tvCtx.newPage()
await tv2.goto(`${BASE}/tv`); await tv2.fill('[data-testid=tv-code]', 'zzzzzz'); await tv2.click('[data-testid=tv-code-go]'); await tv2.waitForLoadState('load')
ok('/tv asks for the 6-character code when it gets letters it does not use', /6-character code/.test(await tv2.locator('[data-testid=tv-code-page]').innerText()))
await tv2.fill('[data-testid=tv-code]', 'ABCDE0'); await tv2.click('[data-testid=tv-code-go]'); await tv2.waitForTimeout(800)
ok('…a wrong code says so', /doesn't match/.test(await tv2.locator('[data-testid=tv-code-page]').innerText()))
await tv2.fill('[data-testid=tv-code]', code.toLowerCase()); await tv2.click('[data-testid=tv-code-go]')
await tv2.waitForURL(/\/t\/[0-9a-f-]{36}\/tv/, { timeout: 10000 }).catch(() => {})
ok('…the right code opens the live screen', tv2.url().endsWith(`/t/${tid}/tv`), tv2.url())
// Old TV browsers: everything works with scripts switched off (a plain form, a board that reloads itself)
const oldTv = await b.newContext({ viewport: { width: 1280, height: 720 }, javaScriptEnabled: false }); const ot = await oldTv.newPage()
await ot.goto(`${BASE}/tv.`)
ok('Old TV: "/tv." still opens the code page', new URL(ot.url()).pathname === '/tv' && await ot.locator('[data-testid=tv-code-page]').count() === 1)
await ot.fill('[data-testid=tv-code]', code); await ot.click('[data-testid=tv-code-go]'); await ot.waitForLoadState('load')
ok('Old TV: the code opens the live board without scripts', ot.url().endsWith(`/t/${tid}/tv`) && await ot.locator('[data-testid=live-row]').count() === 8 && await ot.locator('[data-testid=live-court]').count() === 2)
ok('Old TV: the board reloads itself every few seconds', /http-equiv="refresh" content="5"/.test(await (await fetch(`${BASE}/t/${tid}/tv`)).text()))
await oldTv.close()
// A running tournament dated long ago is still found (the date is whatever the organiser picked)
const realDate = sql(`select date from tournaments where id = '${tid}'`)
sql(`update tournaments set date = date - 90 where id = '${tid}'`)
const old = await get(op, `/api/tournaments/screen-code?code=${code}`)
ok('…even when the tournament is dated months ago, while it is still running', old.id === tid, JSON.stringify(old))
sql(`update tournaments set date = '${realDate}' where id = '${tid}'`)

// Confirm
await ap.locator('[data-testid=score-confirm]').click()
await ap.locator('[data-testid=score-final]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Confirm: final score and waiting for the other court', /5 – 3/.test(await ap.locator('[data-testid=score-final]').innerText().catch(() => '')) && await ap.locator('[data-testid=score-waiting]').count() === 1)
await tv.locator('#moment.sweep').waitFor({ timeout: 10000 }).catch(() => {})
const banner = await tv.locator('[data-testid=live-moment]').textContent().catch(() => '')
ok('Club TV: a banner sweeps across with the result', /Court \d · Final/i.test(banner) && /win 5–3/.test(banner), banner)
ok('…and the court shows FINAL', (await tv.locator('[data-testid=live-court]').allInnerTexts()).some(t => /FINAL/.test(t)))
ok('…the TV fills the screen at any size (no scroll bars)', await tv.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight))

// Voice scoring on the other court (the club team scoring it)
await visit(op, `/tournaments/${tid}/score/${otherCourt.matchId}`)
await op.locator('[data-testid=mode-voice]').click()
await op.locator('[data-testid=voice-mic]').click()   // tap once: it keeps listening
const say = async text => { await op.evaluate(t => { window.__say = t }, text); await op.waitForTimeout(1100) }
await say('three two')
ok('Voice: "three two" sets 3 – 2', (await op.locator('[data-testid=score-1]').innerText()) === '3' && (await op.locator('[data-testid=score-2]').innerText()) === '2')
ok('…shows what it heard', /three two/.test(await op.locator('[data-testid=voice-heard]').innerText()))
ok('…quietly: it does not talk back unless asked', !(await op.evaluate(() => window.__spoken)).includes('Three, two'))
ok('…and keeps listening without another tap', (await op.evaluate(() => window.__starts)) >= 3)
await op.locator('[data-testid=say-back]').check()
await say(`point ${otherCourt.f2[0]}`)
ok(`"point ${otherCourt.f2[0]}" adds a point to that team`, (await op.locator('[data-testid=score-2]').innerText()) === '3')
ok('Say the score back (switched on): "Three all"', (await op.evaluate(() => window.__spoken)).includes('Three all'))
await say('undo')
ok('"undo" takes it back', (await op.locator('[data-testid=score-2]').innerText()) === '2')
await say('nice shot')
ok('Something that is not a score changes nothing', (await op.locator('[data-testid=score-2]').innerText()) === '2' && /Didn't catch/.test(await op.locator('[data-testid=voice-heard]').innerText()))
await say('six two')
ok('"six two" finishes the match', await op.locator('[data-testid=score-confirm]').count() === 1)
await op.locator('[data-testid=score-confirm]').click()
await op.waitForTimeout(1500)

// The next round, by itself
ok('Every court confirmed: round 2 is drawn by itself', sql(`select current_round from tournaments where id = '${tid}'`) === '2')
await ap.locator('[data-testid=score-next]').waitFor({ timeout: 10000 }).catch(() => {})
ok("Alice's phone shows her next court", await ap.locator('[data-testid=score-next-court]').count() === 1)

// Putting a confirmed score right, after the next round has been drawn
await visit(op, `/tournaments/${tid}/score/${mineCourt.matchId}`)
await op.locator('[data-testid=score-fix]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Club team: a confirmed round 1 score can still be changed', await op.locator('[data-testid=score-fix]').count() === 1)
await op.locator('[data-testid=score-fix]').click()
await op.fill('[data-testid=fix-1]', '6'); await op.fill('[data-testid=fix-2]', '2'); await op.locator('[data-testid=fix-save]').click()
await op.waitForTimeout(1200)
ok('…saved, and the points are worked out again', sql(`select team1_score || '-' || team2_score from tournament_matches where id = '${mineCourt.matchId}'`) === '6-2'
  && sql(`select max(total_points) from tournament_players where tournament_id = '${tid}'`) === '6')
ok("A player sees who to ask instead of an edit button", await (async () => { await visit(ap, `/tournaments/${tid}/score/${mineCourt.matchId}`); await ap.waitForTimeout(1500); return await ap.locator('[data-testid=score-fix]').count() === 0 && /Ask the club team/.test(await ap.locator('[data-testid=score-final]').innerText().catch(() => '')) })())
r = await post(ap, '/api/tournament-match-score', { matchId: mineCourt.matchId, team1Score: 1, team2Score: 7, edit: true })
ok('…and the server refuses a player changing it', r.s === 403)
await visit(op, `/tournaments/${tid}`)
ok('Tournament page: round 1 scores have an edit option for the club team', await op.locator('[data-testid=edit-score]').count() >= 1)

// The live leaderboard, with read-outs
await visit(ap, `/tournaments/${tid}/live`)
await ap.locator('[data-testid=live-row]').first().waitFor({ timeout: 10000 }).catch(() => {})
ok('Live leaderboard: everyone, Alice marked as you', await ap.locator('[data-testid=live-row]').count() === 8 && (await ap.locator('[data-testid=live-row]').allInnerTexts()).some(t => /\(you\)/.test(t)))
ok('…the leader has 6 points', /\b6$/.test((await ap.locator('[data-testid=live-row]').first().innerText()).trim()))
await ap.locator('[data-testid=tab-courts]').click()
ok('…Courts tab shows round 2 with a link to score hers', await ap.locator('[data-testid=live-court]').count() === 2 && await ap.locator('[data-testid=live-court-link]').count() >= 1)
await ap.locator('[data-testid=tab-rounds]').click()
ok('…Rounds tab has round 1 results (with the corrected score)', /ROUND 1/.test(await ap.locator('[data-testid=live-board]').innerText()) && /6 – 2/.test(await ap.locator('[data-testid=live-board]').innerText()))
await ap.locator('[data-testid=readouts-toggle]').click()
ok('Read-outs switch on', (await ap.evaluate(() => window.__spoken)).includes('Read-outs are on.'))

// Finish round 2 from the club team's phone
st = await get(op, `/api/tournaments/live?id=${tid}`)
for (const c of st.courts) {
  await post(op, '/api/tournaments/live', { matchId: c.matchId, a: 4, b: 4, version: c.version })
  await post(op, '/api/tournament-match-score', { matchId: c.matchId, team1Score: 4, team2Score: 4 })
}
await ap.waitForFunction(() => window.__spoken.some(t => /last round/.test(t)), null, { timeout: 15000 }).catch(() => {})
ok('The announcer reads out the winner at the end', (await ap.evaluate(() => window.__spoken)).some(t => /That's the last round\. .* wins with \d+ points/.test(t)), JSON.stringify(await ap.evaluate(() => window.__spoken)))
ok('Tournament finished', sql(`select status from tournaments where id = '${tid}'`) === 'completed')
await tv.locator('[data-testid=live-winner]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Club TV shows the winner (it refreshes itself)', await tv.locator('[data-testid=live-winner]').count() === 1)
ok('…as the champion card with a gold medal, and FINISHED', /CHAMPION/.test(await tv.locator('[data-testid=live-winner]').innerText()) && await tv.locator('[data-testid=live-winner] svg[aria-label="1st"]').count() === 1 && /FINISHED/.test(await tv.locator('[data-testid=live-pill]').innerText()))
ok('…medals beside the top three in the final standings', await tv.locator('[data-testid=live-row] svg[aria-label]').count() >= 3)

sql(`delete from tournaments where id = '${tid}'`)
await done(b)
