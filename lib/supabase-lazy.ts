// The browser database client, fetched only when first needed. The client (with its sign-in and live-update
// parts) is the biggest script in the app; parts that only need it after the page is on screen (staying signed
// in, the notification bell) use this so a phone can show the page without downloading it first. Pages that
// need data from it straight away (Book a court) still import lib/supabase-browser directly.
type Client = ReturnType<typeof import('./supabase-browser')['createClient']>
let loading: Promise<Client> | null = null
export const browserClient = (): Promise<Client> => (loading ??= import('./supabase-browser').then(m => m.createClient()))
