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

# `hdiutil convert` on GitHub's macOS 26 runners fails this installer with
# "internal error". Creating an image from a folder is what the desktop build
# already does. A "Resource busy" flake is retried; any other failure moves on
# to the next format instead of repeating a command that failed the same way.
run_hdiutil() {
  local attempt dest="" prev="" arg err="$work/hdiutil.err"
  for arg in "$@"; do
    if [[ "$prev" == "-o" ]]; then
      dest="$arg"
    fi
    prev="$arg"
  done
  if [[ -z "$dest" && "${1:-}" == "hdiutil" && "${2:-}" == "create" ]]; then
    for arg in "$@"; do
      dest="$arg"
    done
  fi
  for attempt in 1 2; do
    # A failed create leaves the destination, and the next attempt then refuses it.
    if [[ -n "$dest" && "$dest" == *.dmg ]]; then
      rm -f "$dest"
    fi
    if "$@" >"$err" 2>&1; then
      cat "$err" >&2 || true
      return 0
    fi
    cat "$err" >&2 || true
    echo "hdiutil failed (attempt ${attempt}): $*" >&2
    if ! grep -q "Resource busy" "$err"; then
      return 1
    fi
    sleep $((attempt * 5))
  done
  return 1
}

rm "$zip"
echo "Packing the signed zip."
ditto -c -k --sequesterRsrc --keepParent "$app" "$zip"
if [[ "$notarize" == true ]]; then
  key_path="$work/AuthKey.p8"
  (umask 077 && printf '%s' "$APPLE_API_KEY" > "$key_path")
  xcrun notarytool submit "$zip" --key "$key_path" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" --wait
  xcrun stapler staple "$app"
  rm "$zip"
  ditto -c -k --sequesterRsrc --keepParent "$app" "$zip"
fi

# Rebuild the installer around the signed app, keeping the volume name and
# Finder layout files (.DS_Store, .background) from upstream's image.
src_mount="$work/src-mount"
staging="$work/staging"
mkdir -p "$src_mount" "$staging"
echo "Mounting the installer."
attempt=1
while true; do
  hdiutil detach "$src_mount" >/dev/null 2>&1 || true
  if hdiutil attach -readonly -nobrowse -noverify -noautoopen -mountpoint "$src_mount" "$dmg"; then
    break
  fi
  echo "hdiutil attach failed (attempt ${attempt})" >&2
  if [[ "$attempt" -eq 3 ]]; then
    exit 1
  fi
  attempt=$((attempt + 1))
  sleep $((attempt * 3))
done
volname="$(diskutil info "$src_mount" | sed -n 's/^[[:space:]]*Volume Name:[[:space:]]*//p' | head -n 1 | sed 's/[[:space:]]*$//')"
if [[ -z "$volname" ]]; then
  echo "The installer image has no volume name." >&2
  exit 1
fi
echo "Installer volume: $volname"
ditto "$src_mount/" "$staging/"
chmod -R u+w "$staging" || true
hdiutil detach "$src_mount" || hdiutil detach -force "$src_mount"
rm -rf "${staging:?}/$app_name"
ditto "$app" "$staging/$app_name"
rm -f "$dmg"
echo "Building the signed installer."
if ! run_hdiutil hdiutil create -volname "$volname" -srcfolder "$staging" -ov -format UDZO -imagekey zlib-level=9 "$dmg" \
  && ! run_hdiutil hdiutil create -volname "$volname" -srcfolder "$staging" -ov -format UDZO "$dmg" \
  && ! run_hdiutil hdiutil create -volname "$volname" -srcfolder "$staging" -ov -format ULFO "$dmg"; then
  echo "Could not build the installer image." >&2
  exit 1
fi
if [[ ! -f "$dmg" && -f "${dmg}.dmg" ]]; then
  mv "${dmg}.dmg" "$dmg"
fi
if [[ ! -f "$dmg" ]]; then
  echo "The signed installer was not written." >&2
  exit 1
fi
hdiutil imageinfo "$dmg"
if [[ "$notarize" == true ]]; then
  xcrun notarytool submit "$dmg" --key "$key_path" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" --wait
  xcrun stapler staple "$dmg"
fi

# The blockmaps describe the unsigned bytes. Without them the updater
# downloads the whole zip instead of a diff.
rm -f "$dir"/*.blockmap
node "$here/update-mac-manifest.mjs" "$manifest"

security delete-keychain "$keychain"
