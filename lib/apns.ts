import http2 from 'node:http2'
import crypto from 'node:crypto'

// Phone alerts to the iPhone app, through Apple's push service (APNs). Needs an APNs key from the Apple Developer
// account: APNS_KEY (the .p8 file's contents), APNS_KEY_ID, APNS_TEAM_ID; APNS_BUNDLE_ID defaults to the app's id.
// APNS_SANDBOX=1 uses Apple's test service (apps run from Xcode). Without the key, nothing is sent.
export const apnsConfigured = (env: Record<string, string | undefined> = process.env) => !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID)

let cached: { jwt: string; at: number } | null = null
function token(env: Record<string, string | undefined>): string {
  // Apple accepts the same signed token for up to an hour; make a new one every 50 minutes.
  if (cached && Date.now() - cached.at < 50 * 60 * 1000) return cached.jwt
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const head = b64({ alg: 'ES256', kid: env.APNS_KEY_ID }), body = b64({ iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) })
  const key = (env.APNS_KEY ?? '').replace(/\\n/g, '\n')
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')
  cached = { jwt: `${head}.${body}.${sig}`, at: Date.now() }
  return cached.jwt
}

// For the tests: the signed token Apple is sent.
export const apnsJwtForTest = (env: Record<string, string | undefined>) => { cached = null; return token(env) }

export type ApnsResult = { token: string; ok: boolean; gone: boolean }

// Sends one alert to each phone. `gone` means Apple says the code is dead (app removed): stop using it.
export async function sendApns(tokens: string[], alert: { title: string; body: string; url?: string }, env: Record<string, string | undefined> = process.env): Promise<ApnsResult[]> {
  if (!apnsConfigured(env) || tokens.length === 0) return []
  const host = env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com'
  const topic = env.APNS_BUNDLE_ID || 'nz.padeltech.app'
  const payload = JSON.stringify({ aps: { alert: { title: alert.title, body: alert.body }, sound: 'default' }, url: alert.url ?? '/home' })
  const client = http2.connect(host)
  client.on('error', () => {})
  try {
    return await Promise.all(tokens.map(t => new Promise<ApnsResult>(resolve => {
      const req = client.request({ ':method': 'POST', ':path': `/3/device/${t}`, authorization: `bearer ${token(env)}`, 'apns-topic': topic, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json' })
      let status = 0, data = ''
      req.on('response', h => { status = Number(h[':status']) })
      req.on('data', c => { data += c })
      req.on('end', () => resolve({ token: t, ok: status === 200, gone: status === 410 || (status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(data)) }))
      req.on('error', () => resolve({ token: t, ok: false, gone: false }))
      req.setTimeout(10000, () => { req.close(); resolve({ token: t, ok: false, gone: false }) })
      req.end(payload)
    })))
  } finally { client.close() }
}
