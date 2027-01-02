// Server-only: game chat (068_game_chat.sql). Every booking has a chat for the people playing it: the booker, the
// friends sharing the court, and anyone who joined through Open play. On an open game with a spot to fill, someone
// thinking of joining can read it and ask a question. The club's owners and managers never read chats; they only hear
// about a message someone reports. Rules that need no database are in lib/chat.ts.
import { getVenue } from '@/lib/venues'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { fmtClock } from '@/lib/clock'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { sendPushToUser } from '@/lib/push'
import { playersOf } from '@/lib/results-server'
import { noteOwners } from '@/lib/owner-notes-server'
import { isDeleted } from '@/lib/deleted'
import { agoWord,
  phaseOf, cleanBody, shouldAlert, guestCanAsk, nextWeek, seenBy, everyoneIn, previewLine, chatType,
  HIDE_AFTER_REPORTS, OPEN_DAYS_AFTER, updateText, REMATCH_QUESTION, canChangeMessage, EDIT_MINUTES, UNDO_DELETE_MINUTES, type Phase,
} from '@/lib/chat'

type Fail = { ok: false; status: number; error: string }
const fail = (status: number, error: string): Fail => ({ ok: false, status, error })
const NOT_ON = fail(503, "Chat isn't switched on yet. Run the 068 database change first.")
const missingColumn = (e: any) => !!e && (e.code === '42703' || /edited_at|deleted_at/.test(e.message ?? ''))
const missingTable = (e: any) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''))

const nameOf = (p: any) => (isDeleted(p) ? 'Deleted player' : (p?.nickname || p?.full_name?.split(' ')[0] || 'Player')) as string
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (date: string) => { const [y, m, d] = date.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d)); return `${DAYS[t.getUTCDay()]} ${d} ${MONTHS[m - 1]}` }
const shortDay = (date: string) => dayLabel(date).split(' ')[0]

export type Game = {
  id: string; hostId: string | null; date: string; startTime: string; endTime: string; status: string
  courtId: string; court: string; slug: string; club: string; paid: boolean; startMs: number; endMs: number; phase: Phase; lesson: boolean
}

async function loadGame(admin: any, bookingId: string, nowMs: number): Promise<Game | null> {
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return null
  const { data: b } = await admin.from('bookings').select('id, user_id, date, start_time, end_time, status, court_id, payment_method, stripe_payment_id, coach_id, courts(name, venue_slug)').eq('id', bookingId).maybeSingle()
  if (!b || !['confirmed', 'pending', 'cancelled'].includes(b.status)) return null
  const slug = (b.courts as any)?.venue_slug ?? ''
  const tz = timezoneForVenueSlug(slug)
  const startMs = venueInstant(b.date, b.start_time, tz).getTime()
  const endMs = venueInstant(b.date, b.end_time ?? b.start_time, tz).getTime()
  return {
    id: b.id, hostId: b.user_id, date: b.date, startTime: b.start_time, endTime: b.end_time ?? b.start_time, status: b.status,
    courtId: b.court_id, court: (b.courts as any)?.name ?? 'Court', slug, club: slug ? getVenue(slug).name : '', paid: !!b.stripe_payment_id || b.payment_method === 'gift', // as My bookings says it
    startMs, endMs, phase: phaseOf(startMs, endMs, nowMs, b.status === 'cancelled'), lesson: !!b.coach_id,
  }
}

type OpenGame = { id: string; visibility: string; status: string; spots_total: number; accepted: number } | null

async function openGameOf(admin: any, bookingId: string): Promise<{ open: OpenGame; joined: string[] }> {
  const { data } = await admin.from('open_matches').select('id, visibility, status, spots_total, open_match_players(player_id, status)')
    .eq('booking_id', bookingId).in('status', ['open', 'full']).order('created_at', { ascending: false }).limit(1)
  const m = (data ?? [])[0]
  if (!m) return { open: null, joined: [] }
  const joined = ((m.open_match_players ?? []) as any[]).filter(p => p.status === 'accepted' && p.player_id).map(p => p.player_id as string)
  return { open: { id: m.id, visibility: m.visibility, status: m.status, spots_total: m.spots_total, accepted: joined.length }, joined }
}

// Everyone playing: the booker, friends sharing the court (not those who said no or were taken off), Open play joiners.
async function membersOf(admin: any, game: Game, joined: string[]): Promise<string[]> {
  const { data: splits } = await admin.from('booking_splits').select('user_id, status').eq('booking_id', game.id).not('user_id', 'is', null)
  const ids = [game.hostId, ...((splits ?? []) as any[]).filter(s => s.status !== 'cancelled' && s.status !== 'declined').map(s => s.user_id), ...joined]
  return Array.from(new Set(ids.filter((x): x is string => !!x)))
}

// Spots the booker has already promised with a pay-to-join link that nobody has taken yet. They count as filled for Open
// play, or the link and a stranger could both take the same spot.
async function linkSpots(admin: any, bookingId: string): Promise<number> {
  const { data } = await admin.from('booking_splits').select('id').eq('booking_id', bookingId).is('user_id', null).eq('status', 'pending')
  return (data ?? []).length
}

type Access = { game: Game; members: string[]; open: OpenGame; member: boolean }

// Who may open a game's chat: its players, and (on an Open play game with a spot left that hasn't started) someone
// thinking of joining, who also keeps reading the questions they asked until the game starts.
async function access(admin: any, viewerId: string, bookingId: string, nowMs: number): Promise<Access | Fail> {
  const game = await loadGame(admin, bookingId, nowMs)
  if (!game) return fail(404, "This game can't be found.")
  const { open, joined } = await openGameOf(admin, game.id)
  const members = await membersOf(admin, game, joined)
  const member = members.includes(viewerId)
  if (!member) {
    let ok = guestCanAsk(open, game.phase)
    if (!ok && game.phase === 'before') {
      const { data } = await admin.from('game_chat_messages').select('id').eq('booking_id', game.id).eq('user_id', viewerId).limit(1)
      ok = (data ?? []).length > 0
    }
    if (!ok) return fail(403, 'This chat is just for the players in this game.')
  }
  return { game, members, open, member }
}

export type ChatPerson = { id: string; name: string; photo: string | null; member: boolean; host: boolean }
export type ChatMessage = {
  id: string; kind: 'text' | 'update' | 'rematch'; body: string; at: string; mine: boolean; hidden: boolean
  edited: boolean; deleted: boolean; canChange: boolean // edit and delete (071)
  by: { id: string; name: string; photo: string | null; guest: boolean } | null
  seen?: number
  rematch?: {
    day: string; yes: string[]; no: string[]; myVote: boolean | null; allIn: boolean; bookHref: string | null; courtFree: boolean | null
    // Once someone books it from here: who, the new game's chat, and the viewer's share to pay (or that it's paid).
    booked: { by: string; chatId: string; share: { splitId: string; amount: string; courtName: string; date: string; time: string; invitedByName: string } | null; paid: boolean; cancelled: boolean } | null
  }
}
export type PartyState = 'host' | 'paid' | 'owes' | 'playing' | 'link' | 'open' | 'empty'
export type ChatView = {
  game: { id: string; when: string; court: string; club: string; phase: Phase; startsAt: number; address: string; date: string; startTime: string; endTime: string }
  party: { id: string | null; name: string; photo: string | null; state: PartyState }[] // who's in, and who has paid (players only)
  me: { id: string; member: boolean; host: boolean; muted: boolean }
  people: ChatPerson[]
  messages: ChatMessage[]
  extras: {
    myShare: { splitId: string; amount: string; courtName: string; date: string; time: string; invitedByName: string } | null
    fourth: { canAsk: boolean; onOpenPlay: boolean; spotsLeft: number }
    rematch: { canAsk: boolean }
    openGame: boolean
    closed: boolean
    cancelled: boolean
  }
}

async function courtFreeAt(admin: any, game: Game, date: string): Promise<boolean | null> {
  try {
    const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', game.slug)
    const ids = ((courts ?? []) as any[]).map(c => c.id)
    if (!ids.length) return null
    const { data: taken } = await admin.from('bookings').select('court_id, start_time, end_time').in('court_id', ids).eq('date', date).in('status', ['confirmed', 'pending', 'blocked'])
    const s = game.startTime.slice(0, 8), e = game.endTime.slice(0, 8)
    const busy = new Set(((taken ?? []) as any[]).filter(t => t.start_time < e && (t.end_time ?? t.start_time) > s).map(t => t.court_id))
    return ids.some(id => !busy.has(id))
  } catch { return null }
}

export async function viewChat(admin: any, viewerId: string, bookingId: string, nowMs = Date.now()): Promise<{ ok: true; view: ChatView } | Fail> {
  const a = await access(admin, viewerId, bookingId, nowMs)
  if ('ok' in a) return a
  const { game, members, open, member } = a

  // Edited / deleted (071) when that database change has been run; the chat works the same without it.
  const read = (cols: string) => admin.from('game_chat_messages').select(cols).eq('booking_id', game.id).order('created_at', { ascending: false }).limit(300)
  let { data: rows, error } = await read('id, user_id, kind, body, meta, hidden_at, created_at, edited_at, deleted_at')
  if (error && missingColumn(error)) ({ data: rows, error } = await read('id, user_id, kind, body, meta, hidden_at, created_at'))
  if (missingTable(error)) return NOT_ON
  const messages = ((rows ?? []) as any[]).reverse()

  const authorIds = messages.map(m => m.user_id).filter(Boolean) as string[]
  const peopleIds = Array.from(new Set([...members, ...authorIds, viewerId]))
  const [{ data: profiles }, { data: states }, { data: splits }] = await Promise.all([
    admin.from('profiles').select('id, full_name, nickname, avatar_url, deleted_at').in('id', peopleIds),
    admin.from('game_chat_state').select('user_id, last_read_at, muted').eq('booking_id', game.id),
    admin.from('booking_splits').select('id, user_id, amount_nzd, status, invited_by').eq('booking_id', game.id).not('user_id', 'is', null),
  ])
  const prof = new Map(((profiles ?? []) as any[]).map(p => [p.id as string, p]))
  const person = (id: string) => { const p = prof.get(id); return { id, name: nameOf(p), photo: isDeleted(p) ? null : (p?.avatar_url ?? null) } }
  const stateOf = new Map(((states ?? []) as any[]).map(s => [s.user_id as string, s]))

  const rematchIds = messages.filter(m => m.kind === 'rematch').map(m => m.id)
  const { data: votes } = rematchIds.length ? await admin.from('game_chat_votes').select('message_id, user_id, yes').in('message_id', rematchIds) : { data: [] }

  const otherStates = members.filter(id => id !== viewerId).map(id => stateOf.get(id) ?? {})
  const lastMine = [...messages].reverse().find(m => m.user_id === viewerId && m.kind !== 'update' && !m.deleted_at)

  const out: ChatMessage[] = []
  for (const m of messages) {
    const at = m.created_at as string
    const deleted = !!m.deleted_at
    const msg: ChatMessage = {
      id: m.id, kind: m.kind, body: deleted ? '' : m.hidden_at ? 'This message was hidden after players reported it.' : m.body, at,
      mine: m.user_id === viewerId, hidden: !!m.hidden_at, deleted, edited: !!m.edited_at && !deleted,
      canChange: canChangeMessage({ kind: m.kind, mine: m.user_id === viewerId, hidden: !!m.hidden_at, deleted, atMs: Date.parse(at) }, game.phase, nowMs),
      by: m.user_id ? { ...person(m.user_id), guest: !members.includes(m.user_id) } : null,
    }
    if (lastMine && m.id === lastMine.id) msg.seen = seenBy(Date.parse(at), otherStates)
    if (m.kind === 'rematch') {
      const vs = ((votes ?? []) as any[]).filter(v => v.message_id === m.id)
      const slot = (m.meta ?? {}) as { date?: string; at?: string; bookedId?: string; bookedBy?: string }
      const allIn = everyoneIn(members, vs)
      const others = members.filter(id => id !== viewerId)
      msg.rematch = {
        day: slot.date ? `${dayLabel(slot.date)}, ${fmtClock(game.startTime)}` : '',
        yes: vs.filter(v => v.yes).map(v => (v.user_id === viewerId ? 'You' : person(v.user_id).name)),
        no: vs.filter(v => !v.yes).map(v => (v.user_id === viewerId ? 'You' : person(v.user_id).name)),
        myVote: vs.find(v => v.user_id === viewerId)?.yes ?? null,
        allIn,
        bookHref: allIn && slot.date && slot.at && member
          ? `/book?club=${encodeURIComponent(game.slug)}&date=${slot.date}&at=${slot.at}${others.length ? `&with=${others.join(',')}` : ''}&rematch=${m.id}`
          : null,
        courtFree: allIn && slot.date && !slot.bookedId ? await courtFreeAt(admin, game, slot.date) : null,
        booked: null,
      }
      if (slot.bookedId) {
        const [{ data: nb }, { data: mySplit }] = await Promise.all([
          admin.from('bookings').select('id, status, date, start_time, courts(name, venue_slug)').eq('id', slot.bookedId).maybeSingle(),
          admin.from('booking_splits').select('id, amount_nzd, status').eq('booking_id', slot.bookedId).eq('user_id', viewerId).maybeSingle(),
        ])
        if (nb) {
          const cur = currencyForRegion((nb.courts as any)?.venue_slug ? getVenue((nb.courts as any).venue_slug).region : null)
          const by = slot.bookedBy === viewerId ? 'You' : person(slot.bookedBy ?? '').name
          msg.rematch.bookHref = null
          msg.rematch.booked = {
            by, chatId: nb.id, cancelled: nb.status === 'cancelled',
            paid: slot.bookedBy === viewerId || mySplit?.status === 'paid',
            share: mySplit?.status === 'pending' && nb.status !== 'cancelled'
              ? { splitId: mySplit.id, amount: formatPrice(Number(mySplit.amount_nzd), cur), courtName: (nb.courts as any)?.name ?? 'Court', date: nb.date, time: fmtClock(nb.start_time), invitedByName: by }
              : null,
          }
        }
      }
    }
    out.push(msg)
  }

  const pending = ((splits ?? []) as any[]).filter(s => s.status === 'pending')
  const mine = pending.find(s => s.user_id === viewerId)
  const currency = currencyForRegion(game.slug ? getVenue(game.slug).region : null)
  const memberCount = members.length
  const links = await linkSpots(admin, game.id), promised = open ? 0 : links
  const spotsLeft = open ? Math.max(0, open.spots_total - open.accepted) : Math.max(0, 4 - memberCount - promised)
  const hasRematch = messages.some(m => m.kind === 'rematch')

  // Opening the chat reads it.
  await admin.from('game_chat_state').upsert({ user_id: viewerId, booking_id: game.id, last_read_at: new Date(nowMs).toISOString() }, { onConflict: 'user_id,booking_id' })
  // ...and clears its bell line.
  await admin.from('notifications').update({ read: true }).eq('user_id', viewerId).eq('type', chatType(game.id)).eq('read', false)

  const people: ChatPerson[] = members.map(id => ({ ...person(id), member: true, host: id === game.hostId }))
  // Who has paid is for the players, not for someone asking a question before they join.
  const paid = new Set(((splits ?? []) as any[]).filter(s => s.status === 'paid').map(s => s.user_id as string)), owes = new Set(pending.map(s => s.user_id as string))
  const stateFor = (id: string): PartyState => (!member ? 'playing' : id === game.hostId ? (game.paid ? 'paid' : 'host') : owes.has(id) ? 'owes' : paid.has(id) ? 'paid' : 'playing')
  const party: ChatView['party'] = people.map(p => ({ id: p.id, name: p.name, photo: p.photo, state: stateFor(p.id) }))
  const more = (n: number, state: PartyState) => { for (let i = 0; i < n && party.length < 4; i++) party.push({ id: null, name: `Spot ${party.length + 1}`, photo: null, state }) }
  if (game.phase === 'before') {
    if (member) more(links, 'link')
    if (open) more(spotsLeft, 'open')
  }
  // Always four places for the players to see, so a game with nobody else in it yet doesn't look broken. (A lesson has its own number.)
  if (member && !game.lesson && game.status !== 'cancelled') more(4, 'empty')
  return {
    ok: true,
    view: {
      game: { id: game.id, when: `${dayLabel(game.date)}, ${fmtClock(game.startTime)}`, court: game.court, club: game.club, phase: game.phase, startsAt: game.startMs, address: game.slug ? getVenue(game.slug).address : '', date: game.date, startTime: game.startTime, endTime: game.endTime },
      party,
      me: { id: viewerId, member, host: viewerId === game.hostId, muted: !!stateOf.get(viewerId)?.muted },
      people,
      messages: out,
      extras: {
        myShare: mine ? { splitId: mine.id, amount: formatPrice(Number(mine.amount_nzd), currency), courtName: game.court, date: game.date, time: fmtClock(game.startTime), invitedByName: person(mine.invited_by ?? game.hostId ?? '').name } : null,
        fourth: { canAsk: member && viewerId === game.hostId && game.phase === 'before' && spotsLeft > 0 && !open, onOpenPlay: !!open, spotsLeft },
        rematch: { canAsk: member && game.phase === 'after' && !hasRematch && members.length > 1 /* somebody to ask */ },
        openGame: !!open && open.visibility === 'public',
        closed: game.phase === 'closed',
        cancelled: game.status === 'cancelled',
      },
    },
  }
}

// Tell everyone else in the chat (and anyone who asked a question in it) about a new message: one bell line per game
// that keeps up to date, and a phone alert at most every 10 minutes. Nothing for someone who muted the game.
async function alertOthers(admin: any, game: Game, members: string[], senderId: string, body: string, atMs: number) {
  try {
    const { data: askers } = await admin.from('game_chat_messages').select('user_id').eq('booking_id', game.id).not('user_id', 'is', null)
    // Someone who only asked a question hears back until the game starts; after that the chat is just for its players.
    const asked = game.phase === 'before' ? ((askers ?? []) as any[]).map(r => r.user_id as string) : []
    const to = Array.from(new Set([...members, ...asked])).filter(id => id !== senderId)
    if (!to.length) return
    const [{ data: states }, { data: sender }] = await Promise.all([
      admin.from('game_chat_state').select('user_id, last_read_at, alerted_at, muted').eq('booking_id', game.id).in('user_id', to),
      admin.from('profiles').select('full_name, nickname, deleted_at').eq('id', senderId).maybeSingle(),
    ])
    const st = new Map(((states ?? []) as any[]).map(s => [s.user_id as string, s]))
    const who = nameOf(sender)
    const title = `${shortDay(game.date)} ${fmtClock(game.startTime)} · ${game.court}`
    const line = `${title} · ${previewLine(who, body)}`
    const type = chatType(game.id)
    for (const id of to) {
      const s = st.get(id)
      if (s?.muted) continue
      const { data: existing } = await admin.from('notifications').select('id').eq('user_id', id).eq('type', type).eq('read', false).limit(1)
      if ((existing ?? []).length) await admin.from('notifications').update({ message: line, created_at: new Date(atMs).toISOString() }).eq('id', existing[0].id)
      else await admin.from('notifications').insert({ user_id: id, type, message: line })
      if (shouldAlert(s, atMs)) {
        await sendPushToUser(admin, id, { title: `${who} · ${title}`, body: body, url: `/chat/${game.id}` }).catch(() => null)
        await admin.from('game_chat_state').upsert({ user_id: id, booking_id: game.id, alerted_at: new Date(atMs).toISOString() }, { onConflict: 'user_id,booking_id' })
      }
    }
  } catch (err) { console.error('Could not alert the chat', game.id, err) }
}

export async function postMessage(admin: any, viewerId: string, bookingId: string, text: unknown, nowMs = Date.now()): Promise<{ ok: true; id: string } | Fail> {
  const body = cleanBody(text)
  if (!body) return fail(400, 'Type a message first.')
  const a = await access(admin, viewerId, bookingId, nowMs)
  if ('ok' in a) return a
  if (a.game.phase === 'closed') return fail(400, 'This chat has closed.')
  const since = new Date(nowMs - 60000).toISOString()
  const { data: recent, error: readErr } = await admin.from('game_chat_messages').select('id').eq('booking_id', a.game.id).eq('user_id', viewerId).gte('created_at', since)
  if (missingTable(readErr)) return NOT_ON
  if ((recent ?? []).length >= 20) return fail(429, "You're sending messages very fast. Wait a moment.")
  const { data: row, error } = await admin.from('game_chat_messages').insert({ booking_id: a.game.id, user_id: viewerId, kind: 'text', body }).select('id, created_at').single()
  if (error || !row) return missingTable(error) ? NOT_ON : fail(500, 'Could not send that. Try again.')
  await admin.from('game_chat_state').upsert({ user_id: viewerId, booking_id: a.game.id, last_read_at: row.created_at }, { onConflict: 'user_id,booking_id' })
  await alertOthers(admin, a.game, a.members, viewerId, body, Date.parse(row.created_at))
  return { ok: true, id: row.id }
}

// A game update the app posts itself ("Ben paid his share"). Never fails the thing it reports on.
export async function postUpdate(admin: any, bookingId: string | null | undefined, body: string): Promise<void> {
  if (!bookingId) return
  try { await admin.from('game_chat_messages').insert({ booking_id: bookingId, user_id: null, kind: 'update', body: body.slice(0, 300) }) } catch { /* chat not switched on yet */ }
}

// "Need a 4th?": the booker puts the empty spots on Open play, with everyone already playing listed as in.
export async function putOnOpenPlay(admin: any, viewerId: string, bookingId: string, nowMs = Date.now()): Promise<{ ok: true; spots: number } | Fail> {
  const a = await access(admin, viewerId, bookingId, nowMs)
  if ('ok' in a) return a
  const { game, members, open } = a
  if (viewerId !== game.hostId) return fail(403, 'Only the person who booked can put a spot on Open play.')
  if (game.phase !== 'before') return fail(400, 'This game has already started.')
  if (open) return fail(400, "It's already on Open play.")
  const promised = await linkSpots(admin, game.id), taken = members.length + promised
  if (taken >= 4) return fail(400, promised ? 'Your invite link already has the last spot. Take it off the booking first.' : 'Your game is already full.')
  const { data: m, error } = await admin.from('open_matches').insert({
    booking_id: game.id, organizer_id: game.hostId, venue_slug: game.slug, court_id: game.courtId, date: game.date,
    start_time: game.startTime, end_time: game.endTime, visibility: 'public', match_type: 'casual', skill_min: 0, skill_max: 7, spots_total: 4 - promised,
  }).select('id').single()
  if (error || !m) return fail(500, 'Could not put it on Open play. Try again.')
  await admin.from('open_match_players').insert(members.map(id => ({ match_id: m.id, player_id: id, status: 'accepted' })))
  const spots = 4 - taken
  const { data: host } = await admin.from('profiles').select('full_name, nickname').eq('id', viewerId).maybeSingle()
  await postUpdate(admin, game.id, `${nameOf(host)} put ${spots === 1 ? 'the empty spot' : `${spots} spots`} on Open play`)
  return { ok: true, spots }
}

// "Same time next week?": asked once a game is over; the asker counts as a yes.
export async function askRematch(admin: any, viewerId: string, bookingId: string, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const a = await access(admin, viewerId, bookingId, nowMs)
  if ('ok' in a) return a
  if (!a.member) return fail(403, 'Only the players in this game can ask.')
  if (a.game.phase !== 'after') return fail(400, 'You can ask once the game is over.')
  const { data: already, error: readErr } = await admin.from('game_chat_messages').select('id').eq('booking_id', a.game.id).eq('kind', 'rematch').limit(1)
  if (missingTable(readErr)) return NOT_ON
  if ((already ?? []).length) return fail(400, 'Someone already asked. Answer in the chat.')
  const slot = nextWeek(a.game.date, a.game.startTime)
  const { data: row, error } = await admin.from('game_chat_messages').insert({ booking_id: a.game.id, user_id: viewerId, kind: 'rematch', body: REMATCH_QUESTION, meta: slot }).select('id, created_at').single()
  if (error || !row) return fail(500, 'Could not ask. Try again.')
  await admin.from('game_chat_votes').upsert({ message_id: row.id, user_id: viewerId, yes: true }, { onConflict: 'message_id,user_id' })
  await alertOthers(admin, a.game, a.members, viewerId, `${REMATCH_QUESTION} ${dayLabel(slot.date)}, ${fmtClock(a.game.startTime)}`, Date.parse(row.created_at))
  return { ok: true }
}

export async function voteRematch(admin: any, viewerId: string, messageId: string, yes: boolean, nowMs = Date.now()): Promise<{ ok: true; allIn: boolean } | Fail> {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return fail(404, "That question can't be found.")
  const { data: m } = await admin.from('game_chat_messages').select('id, booking_id, kind').eq('id', messageId).maybeSingle()
  if (!m || m.kind !== 'rematch') return fail(404, "That question can't be found.")
  const a = await access(admin, viewerId, m.booking_id, nowMs)
  if ('ok' in a) return a
  if (!a.member) return fail(403, 'Only the players in this game can answer.')
  if (a.game.phase === 'closed') return fail(400, 'This chat has closed.')
  await admin.from('game_chat_votes').upsert({ message_id: m.id, user_id: viewerId, yes }, { onConflict: 'message_id,user_id' })
  const { data: votes } = await admin.from('game_chat_votes').select('user_id, yes').eq('message_id', m.id)
  const allIn = everyoneIn(a.members, (votes ?? []) as any[])
  if (allIn && yes) await postUpdate(admin, a.game.id, "Everyone's in for next week. Tap Book it to grab the court")
  return { ok: true, allIn }
}

// "Book it and split" finished: the new booking is linked to the question, so everyone else gets "Pay my share" right
// there (and an alert). Only the player who booked it, for the date the group agreed.
export async function markRematchBooked(admin: any, viewerId: string, messageId: string, bookingId: string, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  if (!/^[0-9a-f-]{36}$/i.test(messageId) || !/^[0-9a-f-]{36}$/i.test(bookingId)) return fail(404, "That question can't be found.")
  const { data: m } = await admin.from('game_chat_messages').select('id, booking_id, kind, meta').eq('id', messageId).maybeSingle()
  if (!m || m.kind !== 'rematch') return fail(404, "That question can't be found.")
  const a = await access(admin, viewerId, m.booking_id, nowMs)
  if ('ok' in a) return a
  if (!a.member) return fail(403, 'Only the players in this game can do that.')
  const meta = (m.meta ?? {}) as { date?: string; at?: string; bookedId?: string }
  if (meta.bookedId) return { ok: true }
  const { data: nb } = await admin.from('bookings').select('id, user_id, date, status').eq('id', bookingId).maybeSingle()
  if (!nb || nb.user_id !== viewerId || nb.date !== meta.date || nb.status === 'cancelled') return fail(400, "That booking isn't next week's game.")
  await admin.from('game_chat_messages').update({ meta: { ...meta, bookedId: nb.id, bookedBy: viewerId } }).eq('id', m.id)
  const { data: who } = await admin.from('profiles').select('full_name, nickname, deleted_at').eq('id', viewerId).maybeSingle()
  const line = `${nameOf(who)} booked next week's court. Tap Pay my share`
  await postUpdate(admin, a.game.id, line)
  await alertOthers(admin, a.game, a.members, viewerId, line, nowMs)
  return { ok: true }
}

export async function setMuted(admin: any, viewerId: string, bookingId: string, muted: boolean, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const a = await access(admin, viewerId, bookingId, nowMs)
  if ('ok' in a) return a
  const { error } = await admin.from('game_chat_state').upsert({ user_id: viewerId, booking_id: a.game.id, muted }, { onConflict: 'user_id,booking_id' })
  if (error) return missingTable(error) ? NOT_ON : fail(500, 'Could not change that. Try again.')
  return { ok: true }
}

// Edit, delete and undo a delete (071): only your own text messages, for EDIT_MINUTES after sending.
async function ownMessage(admin: any, viewerId: string, messageId: string, nowMs: number) {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return fail(404, "That message can't be found.")
  const { data: m, error } = await admin.from('game_chat_messages').select('id, booking_id, user_id, kind, body, hidden_at, created_at, deleted_at').eq('id', messageId).maybeSingle()
  if (error && missingColumn(error)) return fail(503, "Editing messages isn't switched on yet. Run the 071 database change first.")
  if (!m || m.user_id !== viewerId || m.kind !== 'text') return fail(404, "That message can't be found.")
  const a = await access(admin, viewerId, m.booking_id, nowMs)
  if ('ok' in a) return a
  return { m, game: a.game }
}

export async function editMessage(admin: any, viewerId: string, messageId: string, text: unknown, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const body = cleanBody(text)
  if (!body) return fail(400, 'Type a message first.')
  const o = await ownMessage(admin, viewerId, messageId, nowMs)
  if ('ok' in o) return o
  if (!canChangeMessage({ kind: o.m.kind, mine: true, hidden: !!o.m.hidden_at, deleted: !!o.m.deleted_at, atMs: Date.parse(o.m.created_at) }, o.game.phase, nowMs))
    return fail(400, `Messages can only be changed for ${EDIT_MINUTES} minutes after sending.`)
  if (body === o.m.body) return { ok: true }
  const { error } = await admin.from('game_chat_messages').update({ body, edited_at: new Date(nowMs).toISOString() }).eq('id', o.m.id).eq('user_id', viewerId)
  return error ? fail(500, 'Could not save that. Try again.') : { ok: true }
}

export async function deleteMessage(admin: any, viewerId: string, messageId: string, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const o = await ownMessage(admin, viewerId, messageId, nowMs)
  if ('ok' in o) return o
  if (o.m.deleted_at) return { ok: true }
  if (!canChangeMessage({ kind: o.m.kind, mine: true, hidden: !!o.m.hidden_at, deleted: false, atMs: Date.parse(o.m.created_at) }, o.game.phase, nowMs))
    return fail(400, `Messages can only be deleted for ${EDIT_MINUTES} minutes after sending.`)
  const { error } = await admin.from('game_chat_messages').update({ deleted_at: new Date(nowMs).toISOString() }).eq('id', o.m.id).eq('user_id', viewerId)
  return error ? fail(500, 'Could not delete that. Try again.') : { ok: true }
}

export async function undoDelete(admin: any, viewerId: string, messageId: string, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const o = await ownMessage(admin, viewerId, messageId, nowMs)
  if ('ok' in o) return o
  if (!o.m.deleted_at) return { ok: true }
  if (nowMs - Date.parse(o.m.deleted_at) > UNDO_DELETE_MINUTES * 60000) return fail(400, 'Too late to undo that.')
  const { error } = await admin.from('game_chat_messages').update({ deleted_at: null }).eq('id', o.m.id).eq('user_id', viewerId)
  return error ? fail(500, 'Could not undo that. Try again.') : { ok: true }
}

// Report a message: the club's owners are told (with the message), and two reports from different players hide it.
export async function reportMessage(admin: any, viewerId: string, messageId: string, nowMs = Date.now()): Promise<{ ok: true; hidden: boolean } | Fail> {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return fail(404, "That message can't be found.")
  const { data: m } = await admin.from('game_chat_messages').select('id, booking_id, user_id, kind, body, hidden_at').eq('id', messageId).maybeSingle()
  if (!m || m.kind === 'update' || !m.user_id) return fail(404, "That message can't be found.")
  if (m.user_id === viewerId) return fail(400, "You can't report your own message.")
  const a = await access(admin, viewerId, m.booking_id, nowMs)
  if ('ok' in a) return a
  const { data: dup } = await admin.from('game_chat_reports').select('message_id').eq('message_id', m.id).eq('reported_by', viewerId).limit(1)
  if ((dup ?? []).length) return { ok: true, hidden: !!m.hidden_at }
  await admin.from('game_chat_reports').insert({ message_id: m.id, reported_by: viewerId })
  const { data: all } = await admin.from('game_chat_reports').select('reported_by').eq('message_id', m.id)
  const hide = !m.hidden_at && (all ?? []).length >= HIDE_AFTER_REPORTS
  if (hide) await admin.from('game_chat_messages').update({ hidden_at: new Date(nowMs).toISOString() }).eq('id', m.id)
  const { data: author } = await admin.from('profiles').select('full_name, nickname').eq('id', m.user_id).maybeSingle()
  const note = `A player reported a chat message from ${nameOf(author)} (${a.game.club}, ${shortDay(a.game.date)} ${fmtClock(a.game.startTime)}, ${a.game.court}): "${m.body.slice(0, 200)}"${hide ? '. It has been hidden.' : ''}`
  // The club's owners; if it has none yet, the people running PadelTech (owners with no club limit).
  if (!(await noteOwners(admin, a.game.slug, note, { type: 'chat_report' }))) {
    const { data: staff } = await admin.from('profiles').select('id').eq('role', 'admin').is('managed_venue_slug', null).is('managed_country', null)
    if ((staff ?? []).length) await admin.from('notifications').insert((staff as any[]).map(p => ({ user_id: p.id, type: 'chat_report', message: note.slice(0, 500) })))
  }
  return { ok: true, hidden: hide || !!m.hidden_at }
}

// New messages in each of these games since the player last read them (not counting game updates or their own).
export async function unreadCounts(admin: any, userId: string, bookingIds: string[]): Promise<Record<string, number>> {
  const asked = bookingIds.filter(id => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 100)
  if (!asked.length) return {}
  try {
    const players = await playersOf(admin, asked), ids = asked.filter(id => players.get(id)?.includes(userId)) // only games they're in
    if (!ids.length) return {}
    // A deleted or hidden message isn't a new one (deleted_at came with 071; the count works without it).
    const messages = (extra: string) => admin.from('game_chat_messages').select(`booking_id, user_id, kind, created_at, hidden_at${extra}`).in('booking_id', ids).neq('kind', 'update').order('created_at', { ascending: false }).limit(2000)
    const [{ data: states }, first] = await Promise.all([
      admin.from('game_chat_state').select('booking_id, last_read_at').eq('user_id', userId).in('booking_id', ids), messages(', deleted_at'),
    ])
    const { data: rows, error } = first.error && missingColumn(first.error) ? await messages('') : first
    if (error) return {}
    const read = new Map(((states ?? []) as any[]).map(s => [s.booking_id as string, s.last_read_at ? Date.parse(s.last_read_at) : 0]))
    const out: Record<string, number> = {}
    for (const r of (rows ?? []) as any[]) {
      if (r.user_id === userId || r.deleted_at || r.hidden_at) continue
      if (Date.parse(r.created_at) <= (read.get(r.booking_id) ?? 0)) continue
      out[r.booking_id] = (out[r.booking_id] ?? 0) + 1
    }
    return out
  } catch { return {} }
}

// Every chat this player has: games they booked, share or joined that are coming up, on now, or finished in the last week,
// with somebody else in them (or something already said).
type Chat = { id: string; slug: string; court: string; date: string; startTime: string; startMs: number; players: string[] }
async function myChats(admin: any, userId: string, nowMs: number): Promise<Chat[]> {
  const from = new Date(nowMs - (OPEN_DAYS_AFTER + 2) * 86400000).toISOString().slice(0, 10)
  const [{ data: mine }, { data: shared }, { data: joined }] = await Promise.all([
    admin.from('bookings').select('id').eq('user_id', userId).gte('date', from).in('status', ['confirmed', 'pending']).limit(200),
    admin.from('booking_splits').select('booking_id, status, bookings!inner(date)').eq('user_id', userId).gte('bookings.date', from).limit(200),
    admin.from('open_match_players').select('open_matches!inner(booking_id, bookings!inner(date))').eq('player_id', userId).eq('status', 'accepted').gte('open_matches.bookings.date', from).limit(200),
  ])
  const ids = Array.from(new Set([
    ...((mine ?? []) as any[]).map(b => b.id),
    ...((shared ?? []) as any[]).filter(s => s.status !== 'cancelled' && s.status !== 'declined').map(s => s.booking_id),
    ...((joined ?? []) as any[]).map(j => j.open_matches?.booking_id),
  ].filter((x): x is string => !!x)))
  if (!ids.length) return []
  const [{ data: games }, players] = await Promise.all([
    admin.from('bookings').select('id, date, start_time, end_time, status, courts(name, venue_slug)').in('id', ids).in('status', ['confirmed', 'pending']),
    playersOf(admin, ids),
  ])
  return ((games ?? []) as any[]).flatMap(b => {
    const slug = (b.courts as any)?.venue_slug ?? '', tz = timezoneForVenueSlug(slug)
    const startMs = venueInstant(b.date, b.start_time, tz).getTime(), endMs = venueInstant(b.date, b.end_time ?? b.start_time, tz).getTime()
    const who = players.get(b.id) ?? []
    if (phaseOf(startMs, endMs, nowMs, false) === 'closed' || !who.includes(userId)) return []
    return [{ id: b.id, slug, court: (b.courts as any)?.name ?? 'Court', date: b.date, startTime: b.start_time, startMs, players: who }]
  })
}

async function mutedOf(admin: any, userId: string, ids: string[]): Promise<Set<string>> {
  const { data } = ids.length ? await admin.from('game_chat_state').select('booking_id').eq('user_id', userId).eq('muted', true).in('booking_id', ids) : { data: [] }
  return new Set(((data ?? []) as any[]).map(s => s.booking_id as string))
}

// New messages over all of them, for the count on the Chats button. A muted chat stays out of it.
export async function unreadTotal(admin: any, userId: string, nowMs = Date.now()): Promise<number> {
  try {
    const ids = (await myChats(admin, userId, nowMs)).map(c => c.id)
    if (!ids.length) return 0
    const [counts, muted] = await Promise.all([unreadCounts(admin, userId, ids), mutedOf(admin, userId, ids)])
    return Object.entries(counts).reduce((n, [id, c]) => n + (muted.has(id) ? 0 : c), 0)
  } catch { return 0 }
}

export type ChatRow = {
  id: string; day: string; time: string; court: string; club: string; finished: boolean; unread: number; muted: boolean
  people: { id: string; name: string; photo: string | null }[] // the others, not you
  last: { by: string | null; body: string; at: string; ago: string } | null // by: null for a line the app posts itself
}

// The Chats page: the newest message first, then games nobody has said anything in yet, soonest first.
export async function listChats(admin: any, userId: string, nowMs = Date.now()): Promise<ChatRow[]> {
  const chats = await myChats(admin, userId, nowMs)
  if (!chats.length) return []
  const ids = chats.map(c => c.id)
  const read = (extra: string) => admin.from('game_chat_messages').select(`booking_id, user_id, kind, body, hidden_at, created_at${extra}`).in('booking_id', ids).order('created_at', { ascending: false }).limit(2000)
  const [first, counts, muted] = await Promise.all([read(', deleted_at'), unreadCounts(admin, userId, ids), mutedOf(admin, userId, ids)])
  const { data: rows } = first.error && missingColumn(first.error) ? await read('') : first
  const last = new Map<string, any>()
  for (const m of (rows ?? []) as any[]) if (!m.deleted_at && !m.hidden_at && !last.has(m.booking_id)) last.set(m.booking_id, m)
  const who = Array.from(new Set([...chats.flatMap(c => c.players), ...Array.from(last.values()).map(m => m.user_id)].filter((x): x is string => !!x)))
  const { data: people } = await admin.from('profiles').select('id, full_name, nickname, avatar_url, deleted_at').in('id', who)
  const person = new Map(((people ?? []) as any[]).map(p => [p.id as string, p]))
  return chats.filter(c => c.players.length > 1 || last.has(c.id))
    .sort((a, b) => {
      const x = last.get(a.id), y = last.get(b.id)
      return x && y ? Date.parse(y.created_at) - Date.parse(x.created_at) : x ? -1 : y ? 1 : a.startMs - b.startMs
    })
    .map(c => {
      const m = last.get(c.id)
      return {
        id: c.id, day: dayLabel(c.date), time: fmtClock(c.startTime), court: c.court, club: c.slug ? getVenue(c.slug).name : '', finished: c.startMs < nowMs,
        unread: counts[c.id] ?? 0, muted: muted.has(c.id),
        people: c.players.filter(p => p !== userId).map(p => ({ id: p, name: nameOf(person.get(p)), photo: isDeleted(person.get(p)) ? null : person.get(p)?.avatar_url ?? null })),
        last: m ? { by: m.kind === 'update' ? null : m.user_id === userId ? 'You' : nameOf(person.get(m.user_id)), body: updateText(m.body), at: new Date(m.created_at).toISOString(), ago: agoWord(Date.parse(m.created_at), nowMs, timezoneForVenueSlug(c.slug)) } : null,
      }
    })
}
