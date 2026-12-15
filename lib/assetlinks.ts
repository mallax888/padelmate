// Digital Asset Links for the Android app (android/). Google Play's app opens this site full-screen, without
// the browser bar, only once https://<site>/.well-known/assetlinks.json names the app and its signing key.
//
// Read from environment variables so a new key or a new web address never needs a code change:
//   ANDROID_PACKAGE_NAME          e.g. nz.padeltech.app
//   ANDROID_SHA256_FINGERPRINTS   comma-separated SHA-256 fingerprints, e.g. the upload key and Google Play's
//                                 app-signing key ("AB:CD:..."). Spaces and lower case are tidied up.
// With either missing the file is an empty list: valid, and the app simply shows the browser bar.

export type AssetLink = {
  relation: string[]
  target: { namespace: 'android_app'; package_name: string; sha256_cert_fingerprints: string[] }
}

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/

export function normaliseFingerprint(raw: string): string | null {
  const hex = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  if (hex.length !== 64) return null
  const colon = hex.match(/.{2}/g)!.join(':')
  return FINGERPRINT.test(colon) ? colon : null
}

export function buildAssetLinks(packageName?: string, fingerprints?: string): AssetLink[] {
  const pkg = packageName?.trim()
  const prints = Array.from(new Set(
    (fingerprints ?? '').split(',').map(normaliseFingerprint).filter((f): f is string => !!f),
  ))
  if (!pkg || prints.length === 0) return []
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: prints },
  }]
}
