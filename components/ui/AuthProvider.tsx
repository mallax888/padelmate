'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { browserClient } from '@/lib/supabase-lazy'
import type { Session } from '@supabase/supabase-js'
import type { Profile } from '@/types/database'

interface AuthContextValue {
  session: Session | null
  profile: Profile | null
  isLoading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  profile: null,
  isLoading: true,
  signOut: async () => {},
})

export const useAuth = () => useContext(AuthContext)

export default function AuthProvider({
  children,
  session: initialSession,
}: {
  children: React.ReactNode
  session: Session | null
}) {
  const [session, setSession] = useState<Session | null>(initialSession)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // The database client loads just after the page is on screen (lib/supabase-lazy); the server already handed
  // over the session, so nothing waits on it.
  useEffect(() => {
    let alive = true
    let unsubscribe = () => {}
    browserClient().then(supabase => {
      if (!alive) return
      const fetchProfile = async (userId: string) => {
        // Their own profile through my_profile(): other players' contact details are hidden, so a plain read of
        // every column is refused. Before that function is on the database, the plain read still works.
        const own = await (supabase as any).rpc('my_profile').maybeSingle()
        const data = own.error
          ? (await supabase.from('profiles').select('*').eq('id', userId).single()).data
          : own.data
        if (!alive) return
        setProfile(data)
        setIsLoading(false)
      }

      supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
        setSession(currentSession)
        if (currentSession?.user) {
          fetchProfile(currentSession.user.id)
        } else {
          setIsLoading(false)
        }
      })

      const { data: { subscription } } = supabase.auth.onAuthStateChange(
        (_event, newSession) => {
          setSession(newSession)
          if (newSession?.user) {
            fetchProfile(newSession.user.id)
          } else {
            setProfile(null)
            setIsLoading(false)
          }
        }
      )

      unsubscribe = () => subscription.unsubscribe()
    })
    return () => { alive = false; unsubscribe() }
  }, [])

  // Alerts on this phone or computer go to whoever is logged in on it now.
  const me = session?.user.id
  useEffect(() => {
    if (!me) return
    const t = setTimeout(() => { void import('@/lib/push-client').then(p => p.claimDevice(me)).catch(() => {}) }, 1500)
    return () => clearTimeout(t)
  }, [me])

  const signOut = async () => {
    // This phone stops showing their alerts (it may be someone else's next), and only this phone is logged out.
    await (await import('@/lib/push-client')).leaveDevice()
    await (await browserClient()).auth.signOut({ scope: 'local' })
    setProfile(null)
    setSession(null)
  }

  return (
    <AuthContext.Provider value={{ session, profile, isLoading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}