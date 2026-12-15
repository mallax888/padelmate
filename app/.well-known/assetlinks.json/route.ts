// Serves /.well-known/assetlinks.json, which lets the Android app (android/) open this site full-screen.
// Contents come from ANDROID_PACKAGE_NAME and ANDROID_SHA256_FINGERPRINTS; see lib/assetlinks.ts.
import { NextResponse } from 'next/server'
import { buildAssetLinks } from '@/lib/assetlinks'

// Read the variables on every request, so changing them in the host's settings takes effect without a rebuild.
export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json(
    buildAssetLinks(process.env.ANDROID_PACKAGE_NAME, process.env.ANDROID_SHA256_FINGERPRINTS),
    { headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}
