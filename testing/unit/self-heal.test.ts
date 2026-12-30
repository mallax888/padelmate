// Which crashes the app reloads itself for (lib/self-heal.ts). Run: npx -y tsx@4.19.2 testing/unit/self-heal.test.ts
import assert from 'node:assert/strict'
import { healable, mayHeal } from '@/lib/self-heal'
assert.ok(healable('Minified React error #310; visit https://react.dev/errors/310'))
assert.ok(healable('Loading chunk 482 failed.\n(error: /_next/static/chunks/482.js)', 'ChunkLoadError') && healable('Failed to fetch dynamically imported module: x'))
assert.ok(!healable(null) && !healable('Minified React error #418'))
const now = 1_800_000_000_000
assert.ok(mayHeal(null, now) && mayHeal('junk', now) && mayHeal(String(now - 21_000), now) && !mayHeal(String(now - 5_000), now))
console.log('4 passed  ·  self-heal')
