#!/usr/bin/env bash
# Signs upstream's unsigned macOS build with the fork's certificate, so the
# installed app accepts updates: Squirrel.Mac only installs an update signed by
# the same identity as the running app. Works with a self-signed certificate.
# With APPLE_API_KEY, APPLE_API_KEY_ID and APPLE_API_ISSUER set (a Developer ID
# certificate), it also notarizes and staples.
#
# Usage: resign-mac.sh <dir with the DMG, zip and latest-mac.yml>
# Env: MAC_CERT_P12 (base64 .p12), MAC_CERT_PASSWORD
set -euo pipefail

dir="$(cd "$1" && pwd)"
here="$(cd "$(dirname "$0")" && pwd)"
entitlements="$here/entitlements.mac.plist"
: "${MAC_CERT_P12:?MAC_CERT_P12 is required}"
: "${MAC_CERT_PASSWORD:?MAC_CERT_PASSWORD is required}"
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/r3-resign.XXXXXX")"

notarize=false
if [[ -n "${APPLE_API_KEY:-}" && -n "${APPLE_API_KEY_ID:-}" && -n "${APPLE_API_ISSUER:-}" ]]; then
  notarize=true
fi

# Temporary keychain holding only the fork's certificate.
keychain="$work/r3-signing.keychain-db"
keychain_password="$(openssl rand -hex 16)"
printf '%s' "$MAC_CERT_P12" | base64 --decode > "$work/cert.p12"
security create-keychain -p "$keychain_password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$keychain_password" "$keychain"
security import "$work/cert.p12" -k "$keychain" -P "$MAC_CERT_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple: -s -k "$keychain_password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" $(security list-keychains -d user | tr -d '"')

# Not -v: a self-signed identity is untrusted, which codesign accepts.
identity="$(security find-identity -p codesigning "$keychain" | awk '/[0-9]+\)/ { print $2; exit }')"
if [[ -z "$identity" ]]; then
  echo "No code signing identity in MAC_CERT_P12." >&2
  exit 1
fi

timestamp=(--timestamp=none)
if [[ "$notarize" == true ]]; then
  timestamp=(--timestamp)
fi
sign() {
  codesign --force --sign "$identity" --keychain "$keychain" --options runtime \
    --entitlements "$entitlements" "${timestamp[@]}" "$1"
}

shopt -s nullglob
zips=("$dir"/*.zip)
dmgs=("$dir"/*.dmg)
manifests=("$dir"/*-mac.yml)
if [[ ${#zips[@]} -ne 1 || ${#dmgs[@]} -ne 1 || ${#manifests[@]} -ne 1 ]]; then
  echo "Expected one zip, one DMG and one *-mac.yml in $dir." >&2
  exit 1
fi
zip="${zips[0]}"
dmg="${dmgs[0]}"
manifest="${manifests[0]}"

ditto -x -k "$zip" "$work/app"
apps=("$work"/app/*.app)
app="${apps[0]}"
app_name="$(basename "$app")"

# Inside out: loose Mach-O files, then nested bundles deepest first, then the app.
while IFS= read -r -d '' file; do
  if file -b "$file" | grep -q 'Mach-O'; then
    sign "$file"
  fi
done < <(find "$app/Contents" -type f -print0)
while IFS= read -r bundle; do
  sign "$bundle"
done < <(find "$app/Contents" -depth -type d \( -name '*.app' -o -name '*.framework' -o -name '*.xpc' \) | awk '{ print length($0) "\t" $0 }' | sort -rn | cut -f2-)
sign "$app"
codesign --verify --deep --strict --verbose=2 "$app"
echo "Designated requirement: $(codesign -d -r- "$app" 2>&1 | sed -n 's/^designated => //p')"

rm "$zip"
ditto -c -k --sequesterRsrc --keepParent "$app" "$zip"
if [[ "$notarize" == true ]]; then
  key_path="$work/AuthKey.p8"
  (umask 077 && printf '%s' "$APPLE_API_KEY" > "$key_path")
  xcrun notarytool submit "$zip" --key "$key_path" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" --wait
  xcrun stapler staple "$app"
  rm "$zip"
  ditto -c -k --sequesterRsrc --keepParent "$app" "$zip"
fi

# Swap the app inside the DMG, keeping upstream's installer window layout.
hdiutil convert "$dmg" -format UDRW -o "$work/rw.dmg" >/dev/null
hdiutil resize -size "$(($(du -sm "$app" | cut -f1) + 400))m" "$work/rw.dmg"
mount="$work/mount"
mkdir -p "$mount"
hdiutil attach -nobrowse -noverify -noautoopen -mountpoint "$mount" "$work/rw.dmg" >/dev/null
rm -rf "${mount:?}/$app_name"
ditto "$app" "$mount/$app_name"
hdiutil detach "$mount" >/dev/null
rm "$dmg"
hdiutil convert "$work/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$dmg" >/dev/null
if [[ "$notarize" == true ]]; then
  xcrun notarytool submit "$dmg" --key "$key_path" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" --wait
  xcrun stapler staple "$dmg"
fi

# The blockmaps describe the unsigned bytes. Without them the updater
# downloads the whole zip instead of a diff.
rm -f "$dir"/*.blockmap
node "$here/update-mac-manifest.mjs" "$manifest"

security delete-keychain "$keychain"
