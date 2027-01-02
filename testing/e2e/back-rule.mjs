// The Back rule, on every page: pages in the menu have no Back, every other page has exactly one, on a phone and a computer.
// Part-way through a form it goes to the step before; otherwise to the page you came from.
import { chromium, open, visit, ok, done, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim().split('\n').filter(x => x !== 'SET')[0]
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`), B = sql(`select id from bookings where user_id = '${PEOPLE.alice.id}' and status = 'confirmed' order by date desc limit 1`)
const b = await chromium.launch(), o = await open(b, 'owner')
const post = (u, x) => o.page.evaluate(async ([u, x]) => (await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) })).json(), [u, x])
const t = await post('/api/tournaments', { name: 'Back Americano', format: 'americano', venueSlug: 'auckland-takapuna', date: today, courtIds: ['tak-1', 'tak-2'], pointsToWin: 24, totalRounds: 3, settings: { scoring: 'both', live: true, roundMinutes: 15 }, playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'] })
await post('/api/tournaments/generate', { tournamentId: t.id }); const T = t.id
const l = await post('/api/ladders', { name: 'Back ladder', venueSlug: 'auckland-takapuna' }); await o.ctx.close()
const L = l.id ?? l.ladder?.id ?? sql('select id from ladders limit 1'), M = sql(`select id from tournament_matches where tournament_id = '${T}' limit 1`)
const ROUTES = {
  guest: ['/', '/auth/login', '/auth/login?with=email', '/auth/signup', '/auth/forgot-password', '/club', '/club/login', '/club/calculator', '/contact', '/privacy', '/terms', '/refunds', '/club-terms', '/delete-account', '/c/auckland-takapuna', '/c/auckland-albany', '/c/auckland-takapuna/poster', '/c/auckland-takapuna/desk-sheet', `/t/${T}`, `/g/${B}`, '/gift/redeem', '/join/nope', '/nothing-here', '/texts', '/unsubscribe'],
  alice: ['/play', '/home', '/book', '/mybookings', `/mybookings?open=${B}`, '/chat', `/chat/${B}`, `/rain/${B}`, '/find-a-game', '/wallet', '/tournaments', `/tournaments/${T}`, `/tournaments/${T}/live`, ...(M ? [`/tournaments/${T}/score/${M}`] : []), '/leagues', '/ladders', ...(L ? [`/ladders/${L}`] : []), '/players', `/players/${PEOPLE.alice.id}`, `/players/${PEOPLE.ben.id}`, '/record-match', '/record-match?hand=1', '/gift', '/lessons', '/membership', '/ball-boy', '/ball-boy/new?kind=idea', '/delete-account', '/contact', '/terms', '/gift/redeem', '/c/auckland-takapuna'],
  desk: ['/start', '/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin/money', '/players', '/admin/setup', '/admin/team', '/admin/ball-boy', '/admin/guide', '/admin/guide/move', '/admin/starter', '/admin/suggestions', '/tournaments', '/tournaments/new', '/leagues/new', '/ladders/new', '/admin?tab=analytics', '/admin?tab=reports'],
  owner: ['/start', '/admin/money', '/admin/numbers', '/admin/suggestions', '/admin/report', '/admin/fees', '/admin/setup', '/admin/courts', '/admin/setup?open=budget', '/admin/team', '/admin/starter', '/admin/clubs', '/admin/clubs/add', '/admin/welcome', '/admin?tab=analytics', '/admin?tab=reports', '/admin?tab=xero', '/admin/guide', '/players', '/players/import', '/admin/today', '/platform', '/platform/numbers', '/platform/launch', '/platform/ball-boy'] }
// Pages in the menu (or the front door), where Back would have nothing to do.
const NONE = {
  guest: { phone: ['/'], computer: ['/'] },
  alice: { phone: ['/play', '/home', '/book', '/mybookings', '/find-a-game', '/ball-boy'], computer: ['/play', '/home', '/book', '/mybookings', '/find-a-game', '/ball-boy', '/wallet', '/tournaments', '/leagues', '/ladders', '/players', '/record-match', '/gift', '/lessons', '/membership', '/chat'] },
  desk: { phone: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin/money'], computer: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin/money', '/players', '/admin/setup', '/admin/team', '/admin/guide', '/admin/starter', '/admin/suggestions', '/tournaments'] },
  owner: { phone: ['/admin/money', '/admin/suggestions', '/admin/setup', '/admin/team'], computer: ['/admin/money', '/admin/suggestions', '/admin/setup', '/admin/team', '/admin/numbers', '/admin/starter', '/admin?tab=xero', '/admin/guide'] },
}
const vis = "e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' }"
const backs = p => p.evaluate(v => [...document.querySelectorAll('a,button')].filter(eval(v)).filter(e => /^(‹|←)|^back\b/i.test((e.getAttribute('aria-label') || e.innerText || '').trim())).map(e => (e.getAttribute('aria-label') || e.innerText).trim()), vis)
const sign = async (who, width) => {
  const view = { viewport: { width, height: 800 } }
  const { page: p } = who === 'guest' ? { page: await (await b.newContext(view)).newPage() } : await open(b, who, view)
  const mode = { desk: 'manager', owner: 'owner' }[who]; if (mode) await p.context().addCookies([{ name: 'pc_view', value: mode, url: BASE }])
  return p
}
for (const [dev, width] of [['phone', 375], ['computer', 1280]]) {
  await Promise.all(Object.entries(ROUTES).map(async ([who, paths]) => {
    const p = await sign(who, width), bad = []; let n = 0
    for (const path of paths) {
      await p.goto(BASE + path, { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(700)
      // Some pages send you on (a shared game link, All clubs with one club). Mid-move there is nothing to count, so look again
      // once it has settled: the answer must be right on the page you end up on.
      const look = async () => { const u = new URL(p.url()), at = u.pathname + u.search; return { got: await backs(p), want: NONE[who][dev].includes(at) || NONE[who][dev].includes(at.split('?open=')[0]) ? 0 : 1 } }
      let r = null
      for (let i = 0; i < 4 && (!r || r.got.length !== r.want); i++) { if (i) await p.waitForTimeout(1200); r = await look().catch(e => { if (/context was destroyed|navigation/i.test(e.message)) return null; throw e }) }
      const got = r?.got ?? ['page never settled', ''], want = r?.want ?? 1
      n++; if (got.length !== want) bad.push(`${path}: ${got.length} (${got.join(', ')}), want ${want}`)
    }
    ok(`${dev}, ${who}: ${n} pages, one Back where it's needed and none in the menu`, bad.length === 0, bad.join(' | '))
  }))
}
const title = p => p.locator('[data-testid=open-question]').innerText().catch(() => '')
for (const [dev, width, back] of [['phone', 375, '[data-testid=top-back]'], ['computer', 1280, '[data-testid=page-back]']]) {
  const p = await sign('alice', width), B = p.locator(`${back}:visible`)
  // Booking a court: a step back each time, and none on the first step.
  await visit(p, '/book?club=auckland-takapuna'); await p.waitForTimeout(1200)
  ok(`${dev}: Book a court, first step: no Back`, await B.count() === 0)
  const first = await title(p)
  await p.locator('[data-testid=date-grid] button:not([disabled]), [data-testid^=day-]:not([disabled])').nth(9).click(); await p.waitForTimeout(700)
  const second = await title(p)
  ok(`${dev}: …after picking a day there is a Back`, await B.count() === 1 && second !== first, second.slice(0, 60))
  await p.locator('[data-testid=open-question] button', { hasText: /60/ }).first().click(); await p.waitForTimeout(900)
  const third = await title(p); ok(`${dev}: …and one on the times`, third !== second && await B.count() === 1)
  await B.click(); await p.waitForTimeout(700)
  ok(`${dev}: …Back goes to the step before, still booking`, new URL(p.url()).pathname === '/book' && (await title(p)).slice(0, 14) === second.slice(0, 14), (await title(p)).slice(0, 60))
  await B.click(); await p.waitForTimeout(700)
  ok(`${dev}: …and again, to the first step, where it goes away`, (await title(p)).slice(0, 14) === first.slice(0, 14) && await B.count() === 0, (await title(p)).slice(0, 60))
  // My profile > Delete my account > Back is my profile, not Home.
  await visit(p, `/players/${PEOPLE.alice.id}`); await p.locator('a[href="/delete-account"]').first().click(); await p.waitForURL(/delete-account/); await p.waitForTimeout(600)
  await p.locator('[data-testid=page-back]').click()
  ok(`${dev}: Delete my account, Back: your profile, not Home`, await p.waitForURL(/\/players\//, { timeout: 8000 }).then(() => true, () => false), p.url())
  await p.context().close()
  // A new tournament: Back keeps you in the form.
  const d = await sign('desk', width), D = d.locator(`${back}:visible`)
  await visit(d, '/tournaments'); await d.locator('a[href="/tournaments/new"]:visible').first().click(); await d.waitForURL(/tournaments\/new/); await d.waitForTimeout(900)
  await d.locator('[data-testid=court-1]').click().catch(() => {}); await d.locator('[data-testid=flow-continue]').click(); await d.waitForTimeout(700)
  const moved = await d.locator('[data-testid=start-pills]').count() === 0
  await D.click(); await d.waitForTimeout(700)
  ok(`${dev}: New tournament, second question, Back: the first question, nothing lost`, moved && /tournaments\/new/.test(d.url()) && await d.locator('[data-testid=start-pills]').count() === 1 && await d.locator('[data-testid=court-1][aria-pressed=true]').count() === 1, `${moved} ${d.url()}`)
  await D.click()
  ok(`${dev}: …Back again leaves it, to Tournaments`, await d.waitForURL(u => u.pathname === '/tournaments', { timeout: 8000 }).then(() => true, () => false), d.url())
  // Forward two questions, back to the first with Change, then Back: it leaves, first time.
  await d.locator('a[href="/tournaments/new"]:visible').first().click(); await d.waitForURL(/tournaments\/new/); await d.waitForTimeout(900)
  await d.locator('[data-testid=court-1]').click().catch(() => {}); await d.locator('[data-testid=flow-continue]').click(); await d.waitForTimeout(600); await d.locator('[data-testid=flow-continue]').click(); await d.waitForTimeout(600)
  await d.locator('button[aria-label^="Change"]:visible').first().click(); await d.waitForTimeout(700); await D.click()
  ok(`${dev}: …after tapping Change to go back, Back still works first time`, await d.waitForURL(u => u.pathname === '/tournaments', { timeout: 8000 }).then(() => true, () => false), d.url())
  await d.context().close()
}
// A phone: Change on Home, close it, Back: Home again. The menu's own tab has none.
{
  const p = await sign('alice', 375); await visit(p, '/home')
  await p.locator('a[aria-label="Change booking"]:visible').first().click(); await p.waitForURL(/mybookings/); await p.waitForTimeout(1400); await p.keyboard.press('Escape'); await p.waitForTimeout(600)
  ok('phone: Change on Home: My bookings then has a Back', await p.locator('[data-testid=top-back]').count() === 1)
  await p.click('[data-testid=top-back]')
  ok('…one tap and you are Home again', await p.waitForURL(/\/home/, { timeout: 6000 }).then(() => true, () => false), p.url())
  await p.locator('nav a[href="/find-a-game"]:visible').first().click(); await p.waitForURL(/find-a-game/); await p.waitForTimeout(700)
  ok('phone: a tab from the menu has no Back', await p.locator('[data-testid=top-back]').count() === 0)
}
await done(b)
