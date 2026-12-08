// Privacy: no other player's email or phone number ever reaches a player's (or a visitor's) browser, booking screens
// read only court_busy (no names or prices), a player invited to a game still sees it, and the database itself
// refuses the reads the app no longer makes.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const leaks = (bodies, me) => Object.entries(PEOPLE).filter(([k]) => k !== me).flatMap(([, p]) => [p.email, p.phone]).filter(x => bodies.some(b => b.t.includes(x)))
const b = await chromium.launch()

const c = await open(b, 'cara')
for (const p of ['/home', '/find-a-game', `/players/${PEOPLE.alice.id}`, '/players', '/mybookings', '/membership', '/book?club=auckland-takapuna']) await visit(c.page, p)
ok('Cara: Find a game shows who is playing', /Alice/.test((await visit(c.page, '/find-a-game')).html))
// Taken times come with the Book page now (the server reads court_busy); tapping a day checks them again from the phone.
await visit(c.page, '/book?club=auckland-takapuna'); await c.page.locator('[data-testid=date-tile]').nth(1).click(); await c.page.waitForTimeout(1500)
const busy = c.bodies.filter(x => x.u.includes('/rest/v1/court_busy'))
const bookHtml = c.bodies.filter(x => x.u.includes('/book')).map(x => x.t).join('')
ok('Cara: booking screen reads court_busy, with no names or prices', busy.length > 0 && busy.every(x => !/user_id|price/.test(x.t)) && !/initialBusy[^]{0,4000}?(user_id|price_nzd|full_name)/.test(bookHtml.match(/initialBusy[^]{0,4000}/)?.[0] ?? ''))
ok('Cara: no other player email or phone reached her browser', leaks(c.bodies, 'cara').length === 0, leaks(c.bodies, 'cara').join(', '))
ok('Cara: her own profile still loads (own email)', c.bodies.some(x => x.t.includes(PEOPLE.cara.email)))
await c.ctx.close()

const n = await open(b, 'ben')
const mb = await visit(n.page, '/mybookings')
ok("Ben: sees Alice's request to pay his share", /Alice/.test(mb.html) && /22\.50?/.test(mb.html))
ok('Ben: no other player email or phone reached his browser', leaks(n.bodies, 'ben').length === 0, leaks(n.bodies, 'ben').join(', '))
await n.ctx.close()

const v = await open(b, null)
await visit(v.page, '/c/auckland-takapuna')
ok('Visitor: no player email or phone anywhere', leaks(v.bodies, null).length === 0)
await v.ctx.close()

// Straight at the database, the way someone with the public key could.
const keys = Object.fromEntries(execFileSync('node', [new URL('../keys.mjs', import.meta.url).pathname]).toString().trim().split('\n').map(l => l.split('=')))
const api = async (path, token = keys.ANON) => (await fetch(`http://localhost:54321/rest/v1/${path}`, { headers: { apikey: keys.ANON, Authorization: `Bearer ${token}` } })).text()
const tokenFor = async who => (await (await fetch('http://localhost:54321/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: PEOPLE[who].email, password: 'pw12345678' }) })).json()).access_token
const cara = await tokenFor('cara'), ben = await tokenFor('ben')
ok('Database: a visitor reads no bookings', (await api('bookings?select=id')) === '[]')
ok('Database: a visitor reads no player emails', /permission denied/.test(await api('profiles?select=email')))
ok("Database: a player can't read another player's email", /permission denied/.test(await api(`profiles?select=email&id=eq.${PEOPLE.alice.id}`, cara)))
// Her own bookings (another test may have made one) are fine; anyone else's never are.
ok("Database: a player can't read someone else's booking", JSON.parse(await api('bookings?select=id,user_id', cara)).every(r => r.user_id === PEOPLE.cara.id))
ok('Database: an invited player can read the game they are in', /90/.test(await api('bookings?select=price_nzd', ben)))
ok('Database: court_busy has times but no names or prices', !/user_id|price/.test(await api('court_busy?select=*')))
await done(b)
