// Two crashes a reload always fixes, so the app reloads itself instead of showing "Something went wrong":
//   1. a page that sends you elsewhere while it is still being drawn (a fault in this version of Next.js, up to 1 in 10 on a busy machine:
//      React error 310, "Rendered more hooks than during the previous render");
//   2. a tab left open across an update, asking for a file the new version no longer has (a chunk that won't load).
// At most once every 20 seconds, so a page that is really broken still ends on the message.
export const HEAL_KEY = 'padeltech-healed-at'
export const healable = (message: string | null | undefined, name?: string | null): boolean =>
  /Minified React error #310\b|Rendered more hooks|Loading (CSS )?chunk .* failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(message ?? '') || name === 'ChunkLoadError'
export const mayHeal = (last: string | null, nowMs: number): boolean => { const t = Number(last); return !last || !Number.isFinite(t) || nowMs - t > 20_000 }
