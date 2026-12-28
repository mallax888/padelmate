// The signed token sent to Apple's push service: ES256 over header.claims, with the key ID and team ID.
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { apnsConfigured, apnsJwtForTest } from '../../lib/apns'
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const env = { APNS_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), APNS_KEY_ID: 'ABC123DEFG', APNS_TEAM_ID: 'TEAM123456' }
assert.equal(apnsConfigured({}), false)
assert.equal(apnsConfigured(env), true)
const jwt = apnsJwtForTest(env)
const [h, c, s] = jwt.split('.')
const head = JSON.parse(Buffer.from(h, 'base64url').toString()), claims = JSON.parse(Buffer.from(c, 'base64url').toString())
assert.equal(head.alg, 'ES256'); assert.equal(head.kid, 'ABC123DEFG'); assert.equal(claims.iss, 'TEAM123456')
assert.ok(Math.abs(claims.iat - Date.now() / 1000) < 5)
assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')), 'signature checks out')
// A key pasted with \n instead of line breaks (as some settings screens do) still works.
assert.ok(apnsJwtForTest({ ...env, APNS_KEY: env.APNS_KEY.replace(/\n/g, '\\n') }).split('.').length === 3)
console.log('apns: all passed')
