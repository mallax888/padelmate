// The Chats page's words: how long ago, and who is in the game.
import test from 'node:test'
import assert from 'node:assert/strict'
import { agoWord, namesInLine } from '../../lib/chat'

const NZ = 'Pacific/Auckland', now = Date.parse('2027-01-08T01:00:00Z') // Friday 8 January, 2 pm in Auckland
const ago = (mins: number) => agoWord(now - mins * 60000, now, NZ)

test('how long ago, as short as it can be said', () => {
  assert.deepEqual([0, 5, 59, 60, 119, 180].map(ago), ['Now', '5 min', '59 min', '1 hr', '1 hr', '3 hrs'])
  assert.equal(ago(-3), 'Now') // a clock a little ahead
  assert.equal(ago(15 * 60), 'Yesterday') // 11 pm last night is yesterday, though it's only 15 hours
  assert.equal(ago(3 * 1440), 'Tue')
  assert.equal(ago(9 * 1440), '30 Dec')
})
test('who is in it', () => {
  assert.deepEqual([[], ['Ben'], ['Ben', 'Cara'], ['Ben', 'Cara', 'Dan']].map(namesInLine), ['', 'Ben', 'Ben and Cara', 'Ben, Cara and Dan'])
})
