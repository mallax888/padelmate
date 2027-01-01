// One way to tell people something: a line in the bell and an alert on their phone that say the same thing and open the
// same page. Best effort: whatever it is about has already happened, so a message that fails never undoes it.
import { withLink } from '@/lib/notify-links'
import { sendPushToUser } from '@/lib/push'

export async function tell(admin: any, to: string | null | undefined | (string | null | undefined)[], o: { type: string; url: string; title: string; body: string }): Promise<number> {
  const ids = Array.from(new Set((Array.isArray(to) ? to : [to]).filter((x): x is string => !!x)))
  if (!ids.length) return 0
  try {
    const { error } = await admin.from('notifications').insert(ids.map(user_id => ({ user_id, type: withLink(o.type, o.url), message: o.body.slice(0, 500) })))
    if (error) console.error('Could not write to the bell', o.type, error)
  } catch (err) { console.error('Could not write to the bell', o.type, err) }
  await Promise.all(ids.map(id => sendPushToUser(admin, id, { title: o.title, body: o.body, url: o.url }).catch(() => null)))
  return ids.length
}
