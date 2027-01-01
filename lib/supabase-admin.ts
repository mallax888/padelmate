import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export const createAdminClient = () => {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      // Always ask the database. Next.js otherwise keeps an answer read before a route looks at its request, and hands
      // out the same one from then on: a tournament's picture would keep an old score.
      global: { fetch: (url, init) => fetch(url, { ...init, cache: 'no-store' }) },
    }
  )
}
