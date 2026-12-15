#!/usr/bin/env bash
# Rebuilds the PadelTech Android app. See android/README.md.
#
#   cd android && ./build.sh
#
# Needs: Node.js, JDK 17, and the signing key file padeltech-upload.keystore in this folder.
# Asks for the key password, or reads it from BUBBLEWRAP_KEYSTORE_PASSWORD / BUBBLEWRAP_KEY_PASSWORD.
# Produces app-release-signed.apk (to install directly) and app-release-bundle.aab (for Google Play).
set -euo pipefail
cd "$(dirname "$0")"

# The web address lives in ONE place: "host" in twa-manifest.json. Copy it into the other fields that
# repeat it (icons, scope, web manifest), so changing the address is a one-line edit.
node -e '
const fs = require("fs"); const f = "twa-manifest.json"; const j = JSON.parse(fs.readFileSync(f, "utf8"));
const host = j.host.replace(/^https?:\/\//, "").replace(/\/.*$/, ""); j.host = host;
const swap = u => u && u.replace(/^https:\/\/[^/]+/, "https://" + host);
for (const k of ["iconUrl", "maskableIconUrl", "monochromeIconUrl", "webManifestUrl", "fullScopeUrl"]) if (j[k]) j[k] = swap(j[k]);
fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
console.log("Web address: https://" + host);
'

if [ ! -f padeltech-upload.keystore ]; then
  echo "Missing padeltech-upload.keystore — copy the signing key file into the android folder first." >&2
  exit 1
fi

BW="${BW:-npx -y @bubblewrap/cli@1.28.1}"
# Regenerate the Android project from twa-manifest.json (keeps the version number as written there).
$BW update --skipVersionUpgrade
$BW build --skipPwaValidation
