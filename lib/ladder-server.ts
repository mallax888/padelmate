// Server-only: a ladder's challenges. The database functions (011_ladders.sql) keep the rules and move the places; this
// adds what they don't: the other player is told each time, a challenge can be taken back or a match called off (it used
// to lock both players for good), and refusals are in words a player understands.
import { withLink } from '@/lib/notify-links'
import { sendPushToUser } from '@/lib/push'

type Fail = { error: string; status: number }
const fail = (error: string, status = 400): Fail => ({ error, status })
const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)

// What the database said, for a player.
export function plainError(message: string | null | undefined, code?: string | null): string {
  const m = message ?? ''
  if (/one_outgoing/.test(m)) return 'You already have a challenge going. Finish or take that one back first.'
  if (/one_incoming/.test(m)) return "They're already in a challenge. Try again once it's played, or challenge someone else."
  if (code === '23505' || /duplicate key/.test(m)) return "You're already on this ladder."
  if (/not pending|not in a reportable state/.test(m)) return 'That challenge has already changed. The page is up to date now.'
  return /^(You|That player|Player|Only|Winner)/.test(m) ? `${m.replace(/\.$/, '')}.` : 'That didn’t work. Please try again.'
}

const nameOf = (p: any) => String(p?.nickname || p?.full_name?.split(' ')[0] || 'A player')

async function loadChallenge(admin: any, id: string) {
  const { data: c } = await admin.from('ladder_challenges').select('*, ladders(id, name, status)').eq('id', id).maybeSingle()
  if (!c) return null
  const { data: es } = await admin.from('ladder_entries').select('id, player_id, position, profiles(full_name, nickname)').in('id', [c.challenger_entry_id, c.defender_entry_id])
  const by = (eid: string) => ((es ?? []) as any[]).find(e => e.id === eid) ?? null
  return { c, ladder: c.ladders as { id: string; name: string; status: string }, challenger: by(c.challenger_entry_id), defender: by(c.defender_entry_id) }
}

async function tell(admin: any, userId: string | null | undefined, ladder: { id: string; name: string }, title: string, message: string) {
  if (!userId) return
  try {
    await admin.from('notifications').insert({ user_id: userId, type: withLink('ladder_challenge', `/ladders/${ladder.id}`), message })
    await sendPushToUser(admin, userId, { title, body: message, url: `/ladders/${ladder.id}` })
  } catch (e) { console.error('Could not tell a ladder player', e) }
}

// `me` is the player's own database access (the functions check who is asking); `admin` tells the other player.
export async function ladderAction(me: any, admin: any, userId: string, b: any): Promise<{ ok: true } | Fail> {
  if (b?.action === 'join') {
    if (!isId(b.ladderId)) return fail('Ladder not found.', 404)
    const { data: l } = await admin.from('ladders').select('status').eq('id', b.ladderId).maybeSingle()
    if (!l) return fail('Ladder not found.', 404)
    if (l.status === 'archived') return fail('This ladder has finished.')
    const { error } = await me.rpc('join_ladder', { p_ladder_id: b.ladderId })
    return error ? fail(plainError(error.message, error.code)) : { ok: true }
  }

  if (b?.action === 'challenge') {
    if (!isId(b.entryId)) return fail('Player not found.', 404)
    const { data: e } = await admin.from('ladder_entries').select('ladders(status)').eq('id', b.entryId).maybeSingle()
    if ((e?.ladders as any)?.status === 'archived') return fail('This ladder has finished.')
    const { data: id, error } = await me.rpc('create_ladder_challenge', { p_defender_entry_id: b.entryId })
    if (error) return fail(plainError(error.message, error.code))
    const x = await loadChallenge(admin, id as string)
    if (x) await tell(admin, x.defender?.player_id, x.ladder, 'You’ve been challenged', `${nameOf(x.challenger?.profiles)} challenged you for ${place(x.defender?.position)} on ${x.ladder.name}. Accept or decline.`)
    return { ok: true }
  }

  if (!isId(b?.challengeId)) return fail('Challenge not found.', 404)
  const x = await loadChallenge(admin, b.challengeId)
  if (!x) return fail('Challenge not found.', 404)
  const mine = userId === x.challenger?.player_id ? 'challenger' : userId === x.defender?.player_id ? 'defender' : null
  if (!mine) return fail('Only the two players can do that.', 403)
  const who = nameOf((mine === 'challenger' ? x.challenger : x.defender)?.profiles), other = mine === 'challenger' ? x.defender : x.challenger

  if (b.action === 'accept' || b.action === 'decline') {
    const { error } = await me.rpc('respond_ladder_challenge', { p_challenge_id: b.challengeId, p_accept: b.action === 'accept' })
    if (error) return fail(plainError(error.message, error.code))
    await tell(admin, other?.player_id, x.ladder, b.action === 'accept' ? 'Challenge accepted' : 'Challenge declined',
      b.action === 'accept' ? `${who} accepted your challenge on ${x.ladder.name}. Book a court and play.` : `${who} declined your challenge on ${x.ladder.name}. You can challenge someone else.`)
    return { ok: true }
  }

  // Take back a challenge nobody has answered (the challenger), or call off an agreed match (either player).
  if (b.action === 'cancel') {
    if (x.c.status === 'pending' && mine !== 'challenger') return fail('Decline it instead.')
    const { data: off } = await admin.from('ladder_challenges').update({ status: 'declined', responded_at: new Date().toISOString() }).eq('id', x.c.id).in('status', ['pending', 'accepted']).select('id')
    if (!off?.length) return fail(plainError('Challenge is not pending'))
    await tell(admin, other?.player_id, x.ladder, x.c.status === 'pending' ? 'Challenge taken back' : 'Match called off',
      x.c.status === 'pending' ? `${who} took back their challenge on ${x.ladder.name}.` : `${who} called off your ${x.ladder.name} match. Nobody moves.`)
    return { ok: true }
  }

  if (b.action === 'result') {
    if (!isId(b.winnerEntryId)) return fail('Pick who won.')
    const score = typeof b.score === 'string' ? b.score.trim().slice(0, 40) || null : null
    const { error } = await me.rpc('report_ladder_challenge', { p_challenge_id: b.challengeId, p_winner_entry_id: b.winnerEntryId, p_score: score })
    if (error) return fail(plainError(error.message, error.code))
    const won = b.winnerEntryId === x.c.challenger_entry_id ? x.challenger : x.defender
    await tell(admin, other?.player_id, x.ladder, 'Ladder result', `${who} entered your ${x.ladder.name} match: ${won?.player_id === other?.player_id ? 'you' : nameOf(won?.profiles)} won${score ? `, ${score}` : ''}.`)
    return { ok: true }
  }
  return fail('Invalid request.')
}

const place = (n?: number | null) => (n ? `#${n}` : 'their place')

// Someone left a ladder (their account was deleted): everyone below moves up, so no place is missing.
export async function closeGaps(admin: any, ladderIds: string[]): Promise<void> {
  for (const id of ladderIds) {
    const { data } = await admin.from('ladder_entries').select('id, position').eq('ladder_id', id).order('position')
    const rows = (data ?? []) as any[]
    for (let i = 0; i < rows.length; i++) if (rows[i].position !== i + 1) await admin.from('ladder_entries').update({ position: i + 1 }).eq('id', rows[i].id)
  }
}
