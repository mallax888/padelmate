// The words on the tournament page: first names (an initial when two share one), "You" first, and how many matches in all.
import assert from 'node:assert/strict'
import { matchSides, matchesInAll, shortNames, type VMatch, type VPlayer, type VTournament } from '../../lib/tournament-view'
import { getInitials } from '../../lib/utils'

// One set of initials for a person everywhere: first name and surname, never the middle name.
assert.deepEqual(['Mary Jane Smith', 'Mary Smith', 'Mary', '  ', null].map(getInitials), ['MS', 'MS', 'M', '?', '?'])

const p = (id: string, guest_name: string): VPlayer => ({ id, player_id: null, guest_name, total_points: 0, games_played: 0, games_won: 0 })
const players = [p('a', 'Ben Friend'), p('b', 'Ben Stone'), p('c', 'Cara Other'), p('d', 'Dan')]
const names = shortNames(players)
assert.deepEqual(['a', 'b', 'c', 'd'].map(x => names.get(x)), ['Ben F.', 'Ben S.', 'Cara', 'Dan'])

const m = (round: number, over: Partial<VMatch> = {}): VMatch => ({ id: `m${round}`, round_number: round, court_id: 'x', status: 'pending', team1_player1_id: 'a', team1_player2_id: 'c', team2_player1_id: 'b', team2_player2_id: 'd', team1_score: null, team2_score: null, ...over })
assert.deepEqual(matchSides(m(1), names, new Set()), { side1: 'Ben F. and Cara', side2: 'Ben S. and Dan', mySide: 0 })
assert.deepEqual(matchSides(m(1), names, new Set(['d'])), { side1: 'Ben F. and Cara', side2: 'You and Ben S.', mySide: 2 }, 'you come first, whichever seat you have')

const t = (over: Partial<VTournament>): VTournament => ({ id: 't', format: 'americano', status: 'in_progress', court_ids: ['1'], total_rounds: 4, current_round: 1, ...over })
assert.equal(matchesInAll(t({}), [m(1), m(1), m(2), m(2)]), 8, 'rounds still to be drawn count')
assert.equal(matchesInAll(t({}), []), 0)
assert.equal(matchesInAll(t({ status: 'completed' }), [m(1), m(2)]), 2, 'ended early: only what was drawn')
assert.equal(matchesInAll(t({ format: 'single_elim' }), [m(1), m(1)]), 2, 'a knockout counts the matches drawn')
console.log('  ok  ·  match names and counts')
