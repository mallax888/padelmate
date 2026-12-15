// Unit checks for the Android app's Digital Asset Links (lib/assetlinks.ts, served at /.well-known/assetlinks.json).
// Run: npx -y tsx@4.19.2 testing/unit/assetlinks.test.ts
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { buildAssetLinks, normaliseFingerprint } from '@/lib/assetlinks'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

const A = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':')
const B = Array.from({ length: 32 }, () => 'AB').join(':')

check('nothing set: an empty list, not an error', () => {
  assert.deepEqual(buildAssetLinks(undefined, undefined), [])
  assert.deepEqual(buildAssetLinks('nz.padeltech.app', ''), [])
  assert.deepEqual(buildAssetLinks('', A), [])
  assert.deepEqual(buildAssetLinks('nz.padeltech.app', 'not-a-fingerprint'), [])
})
check('package and two keys (upload key and Google Play signing key)', () => {
  const links = buildAssetLinks(' nz.padeltech.app ', `${A}, ${B.toLowerCase()} ,`)
  assert.equal(links.length, 1)
  assert.deepEqual(links[0].relation, ['delegate_permission/common.handle_all_urls'])
  assert.equal(links[0].target.namespace, 'android_app')
  assert.equal(links[0].target.package_name, 'nz.padeltech.app')
  assert.deepEqual(links[0].target.sha256_cert_fingerprints, [A, B])
})
check('fingerprints tidied: no colons, lower case, duplicates', () => {
  assert.equal(normaliseFingerprint(A.replace(/:/g, '').toLowerCase()), A)
  assert.equal(normaliseFingerprint(A.slice(0, -3)), null)
  assert.deepEqual(buildAssetLinks('x.y', `${A},${A}`)[0].target.sha256_cert_fingerprints, [A])
})
check('route file exists where Android looks for it', () => {
  assert.ok(existsSync('app/.well-known/assetlinks.json/route.ts'))
})

console.log(`\n${pass} passed, 0 failed`)
