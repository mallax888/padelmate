import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Serves /.well-known/apple-app-site-association, which tells iPhones the PadelTech app (mobile/) belongs to this
// site: Face ID sign-in (passkeys) works inside the app, and PadelTech links tapped in WhatsApp or Mail open in the
// app. Needs APPLE_TEAM_ID (the Apple Developer team ID) in the site's settings; the app's ID is nz.padeltech.app.
export function GET() {
  const team = (process.env.APPLE_TEAM_ID ?? '').trim()
  const bundle = (process.env.APPLE_BUNDLE_ID ?? 'nz.padeltech.app').trim()
  const apps = team ? [`${team}.${bundle}`] : []
  return NextResponse.json({
    applinks: { details: apps.map(appID => ({ appIDs: [appID], components: [{ '/': '/api/*', exclude: true }, { '/': '/*' }] })) },
    webcredentials: { apps },
  }, { headers: { 'Cache-Control': 'public, max-age=3600' } })
}
