// Ball Boy's rules: what has to be filled in, the line on the club's list, who hears and when phones buzz.
import { buzzes, checkPhoto, checkTell, isNow, othersText, seesJob, sortLines, titleFor, type TellInput } from '../../lib/ball-boy'
let pass = 0, fail = 0
const ok = (n: string, c: boolean, x?: unknown) => { c ? pass++ : fail++; if (!c) console.log('FAIL', n, x ?? '') }
const C = '11111111-1111-1111-1111-111111111111'
const val = (r: any): TellInput => r.value
ok('A net on a court needs no words', !!val(checkTell({ kind: 'fix', what: 'net', courtId: C })))
ok('...not on a court, it does', 'error' in checkTell({ kind: 'fix', what: 'net' }))
ok('Something else broken needs words', 'error' in checkTell({ kind: 'fix', what: 'other', courtId: C }) && !!val(checkTell({ kind: 'fix', what: 'other', courtId: C, body: 'Bench is cracked' })))
ok('Broken needs a what', 'error' in checkTell({ kind: 'fix', courtId: C, body: 'hello there' }))
ok('Made-up kinds and whats are refused', 'error' in checkTell({ kind: 'nope', body: 'hello' }) && 'error' in checkTell({ kind: 'money', what: 'nope', body: 'hello' }) && 'error' in checkTell(null))
ok('An idea is just words', !!val(checkTell({ kind: 'idea', body: 'Music on Fridays' })) && 'error' in checkTell({ kind: 'idea', body: '  ' }))
ok('Only something broken can be urgent; only something else goes to PadelTech', !val(checkTell({ kind: 'idea', body: 'abc', urgent: true, toPadelTech: true })).urgent && !val(checkTell({ kind: 'idea', body: 'abc', toPadelTech: true })).toPadelTech && val(checkTell({ kind: 'else', body: 'abc', toPadelTech: true })).toPadelTech)
ok('Notes are cut at 600 and lose control characters', val(checkTell({ kind: 'idea', body: 'a\u0000b' + 'x'.repeat(900) })).body.length === 600)
const t = (r: object, court: string | null = null) => titleFor(val(checkTell(r)), court)
ok('Titles', t({ kind: 'fix', what: 'net', courtId: C }, 'Court 2') === 'Net, Court 2' && t({ kind: 'fix', what: 'other', courtId: C, body: 'Bench is cracked' }, 'Court 2') === 'Court 2: Bench is cracked' && t({ kind: 'lost', what: 'lost', body: 'blue bottle' }) === 'Lost: blue bottle' && t({ kind: 'money', what: 'refund', body: 'where is it' }) === 'Refund')
ok('A title never quotes what was said about another player', t({ kind: 'player', body: 'Sam was rude to me' }) === 'About another player')
ok('Long titles are cut on a word', t({ kind: 'idea', body: 'Could we please have some music on the courts every Friday evening from six' }).length <= 60)
ok('Photos: only a small JPEG', checkPhoto('data:image/jpeg;base64,/9j/4AAQ') === '/9j/4AAQ' && checkPhoto('data:image/png;base64,iVBOR') === null && checkPhoto('/9j/<script>') === null && checkPhoto('/9j/' + 'A'.repeat(700001)) === null && checkPhoto(null) === null)
ok('Managers never see "about another player" or ideas; investors do; players nothing', !seesJob('staff', 'player') && !seesJob('staff', 'idea') && seesJob('staff', 'fix') && seesJob('admin', 'player') && !seesJob('member', 'fix'))
ok('Phones: urgent at 3 am yes, a lost bottle no, an idea never', buzzes('fix', true, 3) && !buzzes('lost', false, 3) && !buzzes('lost', false, 21) && buzzes('lost', false, 7) && !buzzes('idea', false, 12))
const L = (id: string, status: any, urgent: boolean, createdAt: string) => ({ id, status, urgent, createdAt })
const order = sortLines([L('done', 'sorted', true, '1'), L('on', 'on_it', false, '1'), L('new2', 'new', false, '3'), L('new1', 'new', false, '2'), L('nowOn', 'on_it', true, '1'), L('now', 'new', true, '9')]).map(x => x.id).join()
ok('Order: now, now but someone has it, new oldest first, on it, sorted', order === 'now,nowOn,new1,new2,on,done', order)
ok('Now stops counting once sorted', isNow(L('a', 'new', true, '1')) && !isNow(L('a', 'sorted', true, '1')))
ok('Others', othersText(1) === null && othersText(2)!.startsWith('Someone else') && othersText(4)!.startsWith('3 others'))
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0)
