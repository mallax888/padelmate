// The message that goes with an invite or a game link (pure). When and where first, so it still makes sense in an app that
// doesn't show the ticket picture; then what's asked of them; then one link. No emoji.
const day = (when: string) => when.replace(/^(\w{3}), /, '$1 ')

export type InviteMessage = {
  when: string; court: string; venueName: string; link: string
  // *stars* make a line bold in WhatsApp; an email shows them as stars.
  bold?: boolean
} & ({ kind: 'spots'; left: number; each: string } | { kind: 'saved'; share?: string } | { kind: 'game'; share?: string })

export function inviteMessage(m: InviteMessage): string {
  const head = `Padel, ${day(m.when)}`
  const ask = m.kind === 'spots' ? `${m.left === 1 ? '1 spot left' : `${m.left} spots left`}, ${m.each}${m.left === 1 ? '' : ' each'}.\nFirst to pay is in:`
    : m.kind === 'saved' ? `I\u2019ve saved you a spot. ${m.share ? `Your share is ${m.share}.` : 'It\u2019s on me, nothing to pay.'}\nJoin here:`
    : `${m.share ? `Your share is ${m.share}.\nPay and chat here:` : 'Game details and chat:'}`
  return `${m.bold ? `*${head}*` : head}\n${m.venueName}, ${m.court}\n\n${ask}\n${m.link}`
}
