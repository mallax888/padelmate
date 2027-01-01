// Test-only stand-in for Supabase: /rest/v1 goes to a real PostgREST, /auth/v1 is a tiny password login.
import http from 'node:http'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'
const SECRET = 'test-secret-test-secret-test-secret-123456'
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
export const sign = claims => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64(claims); return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}` }
const q = sql => execFileSync("psql", ["-h", "/tmp", "-p", "5434", "-U", "postgres", "-d", "padel", "-At", "-c", sql]).toString().trim()
// The account's own details (name, mobile from the sign-up form), as Supabase puts them on the session.
const meta = id => { try { return JSON.parse(q(`select coalesce(raw_user_meta_data, '{}'::jsonb) from auth.users where id = '${id}'`) || '{}') } catch { return {} } }
const session = u => { const now = Math.floor(Date.now() / 1000); const user = { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'email' }, user_metadata: meta(u.id), created_at: new Date().toISOString() }
  return { access_token: sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, exp: now + 86400, iat: now }), token_type: 'bearer', expires_in: 86400, expires_at: now + 86400, refresh_token: 'r-' + u.id, user } }
const body = req => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d)) })
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*'); res.setHeader('Access-Control-Allow-Methods', '*'); res.setHeader('Access-Control-Expose-Headers', '*')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  if (url.pathname.startsWith('/rest/v1')) {
    if (process.env.STUB_DELAY_MS) await new Promise(r => setTimeout(r, Number(process.env.STUB_DELAY_MS))) // timing tests: the distance to a real database
    const data = await body(req); const headers = { ...req.headers }; delete headers.host
    const auth = headers.authorization || ''
    if (!auth || auth === `Bearer ${headers.apikey}` && !auth.includes('.')) delete headers.authorization
    const up = http.request({ host: '127.0.0.1', port: 3001, path: url.pathname.slice(8) + url.search, method: req.method, headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
    up.on('error', e => { res.writeHead(502); res.end(String(e)) }); up.end(data); return
  }
  if (url.pathname.startsWith('/auth/v1')) {
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    const raw = await body(req); const b = raw ? JSON.parse(raw) : {}
    if (url.pathname === '/auth/v1/token') {
      const email = url.searchParams.get('grant_type') === 'refresh_token' ? null : b.email
      const id = email ? q(`select id from auth.users where email = '${String(email).replace(/'/g, "''")}' and encrypted_password = '${String(b.password).replace(/'/g, "''")}'`)
                       : String(b.refresh_token || '').slice(2)
      if (!id) return send(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials' })
      return send(200, session({ id, email: q(`select email from auth.users where id = '${id}'`) }))
    }
    if (url.pathname === '/auth/v1/user') {
      const t = (req.headers.authorization || '').split(' ')[1] || ''; try { const p = JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); if (p.sub) return send(200, session({ id: p.sub, email: p.email }).user) } catch {}
      return send(401, { msg: 'no user' })
    }
    if (url.pathname === '/auth/v1/logout') { res.writeHead(204); return res.end() }
    // A player signing up (email confirmation off, as on the live project): the account and a session straight away.
    if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
      const esc = v => String(v ?? '').replace(/'/g, "''")
      if (q(`select id from auth.users where lower(email) = lower('${esc(b.email)}')`)) return send(422, { code: 'user_already_exists', msg: 'User already registered' })
      const id = q(`insert into auth.users (email, encrypted_password, raw_user_meta_data) values ('${esc(b.email)}', '${esc(b.password)}', '${esc(JSON.stringify(b.data ?? {}))}'::jsonb) returning id`).split('\n')[0]
      return send(200, session({ id, email: b.email }))
    }
    // Account made by the server (a club invite being accepted), like Supabase's admin createUser.
    if (url.pathname === '/auth/v1/admin/users' && req.method === 'POST') {
      const esc = v => String(v ?? '').replace(/'/g, "''")
      if (q(`select id from auth.users where lower(email) = lower('${esc(b.email)}')`)) return send(422, { code: 'email_exists', msg: 'A user with this email address has already been registered' })
      const id = q(`insert into auth.users (email, encrypted_password, raw_user_meta_data) values ('${esc(b.email)}', '${esc(b.password)}', '${esc(JSON.stringify(b.user_metadata ?? {}))}'::jsonb) returning id`).split('\n')[0]
      return send(200, { ...session({ id, email: b.email }).user, user_metadata: b.user_metadata ?? {} })
    }
    // Account changed by the server (Delete my account closes the login), like Supabase's admin updateUserById.
    const upd = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(url.pathname)
    // Looking a user up by id, like Supabase's admin getUserById.
    if (upd && req.method === 'GET') {
      const email = q(`select email from auth.users where id = '${upd[1]}'`)
      return email ? send(200, session({ id: upd[1], email }).user) : send(404, { code: 'user_not_found', msg: 'User not found' })
    }
    if (upd && req.method === 'PUT') {
      const esc = v => String(v ?? '').replace(/'/g, "''")
      const sets = []
      if (b.email) sets.push(`email = '${esc(b.email)}'`)
      if (b.password) sets.push(`encrypted_password = '${esc(b.password)}'`)
      if (b.user_metadata) sets.push(`raw_user_meta_data = '${esc(JSON.stringify(b.user_metadata))}'::jsonb`)
      if (sets.length) q(`update auth.users set ${sets.join(', ')} where id = '${upd[1]}'`)
      return send(200, { id: upd[1], email: b.email ?? null, user_metadata: b.user_metadata ?? {} })
    }
    return send(200, {})
  }
  res.writeHead(404); res.end()
}).listen(54321, () => console.log('stub on 54321'))
