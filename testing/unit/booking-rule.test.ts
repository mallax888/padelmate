// A booking keeps the cancellation rule it was made under, whatever the club's rule is now.
import assert from 'node:assert/strict'
import { bookingRule, cancelOutcome, type CancellationRule } from '../../lib/cancellation-rules'
const strict: CancellationRule = { freeHours: 48, after: 'keep' }, easy: CancellationRule = { freeHours: 2, after: 'half' }
const booked = { cancel_hours: 24, cancel_after: 'half' }
assert.deepEqual(bookingRule(booked, strict), { freeHours: 24, after: 'half' }); assert.deepEqual(bookingRule(booked, easy), { freeHours: 24, after: 'half' })
assert.equal(cancelOutcome(30, bookingRule(booked, strict)), 'full', '30 hours before, booked at 24: all back, though the club now asks for 48'); assert.equal(cancelOutcome(30, strict), 'none')
assert.deepEqual(bookingRule({ cancel_hours: 12, cancel_after: 'keep' }, easy), { freeHours: 12, after: 'keep' })
// Nothing copied onto it (made before the 086 change), or nonsense: the club's rule.
for (const b of [null, undefined, {}, { cancel_hours: null, cancel_after: null }, { cancel_hours: 7, cancel_after: 'keep' }]) assert.deepEqual(bookingRule(b as any, strict), strict)
console.log('Booked cancellation rule checks passed')
