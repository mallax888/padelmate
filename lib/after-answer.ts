// Work nobody should have to wait for (telling other people, tidying up): it carries on after the answer has gone back.
// On Vercel the copy that answered is kept running until it's done; anywhere else (the tests) it is simply waited for.
import { waitUntil } from '@vercel/functions'

export async function afterAnswer(what: string, work: () => Promise<unknown>): Promise<void> {
  const done = work().catch(err => console.error(`After answering, ${what} failed`, err))
  if (process.env.VERCEL) waitUntil(done)
  else await done
}
