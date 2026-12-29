#!/bin/bash
# Sube un paquete a la tienda de Chrome y lo manda a revisión. Uso: scripts/publish-store.sh paquete.zip
# Necesita EXTENSION_ID, PUBLISHER_ID y SERVICE_ACCOUNT, la clave JSON de la cuenta de servicio.
set -euo pipefail
API=${CHROME_API:-https://chromewebstore.googleapis.com}
ITEM="publishers/$PUBLISHER_ID/items/$EXTENSION_ID"
fail() { echo "::error::$1"; exit 1; }

# La clave se usa sin pasar por la línea de comandos ni por el registro.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
umask 077
jq -r .private_key <<<"$SERVICE_ACCOUNT" > "$tmp/key"
encode() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
now=$(date +%s)
url=$(jq -r .token_uri <<<"$SERVICE_ACCOUNT")
claims=$(jq -c --argjson now "$now" '{iss: .client_email, aud: .token_uri, scope: "https://www.googleapis.com/auth/chromewebstore", iat: $now, exp: ($now + 1800)}' <<<"$SERVICE_ACCOUNT")
unsigned="$(printf '{"alg":"RS256","typ":"JWT"}' | encode).$(printf %s "$claims" | encode)"
printf 'grant_type=urn%%3Aietf%%3Aparams%%3Aoauth%%3Agrant-type%%3Ajwt-bearer&assertion=%s' \
  "$unsigned.$(printf %s "$unsigned" | openssl dgst -sha256 -sign "$tmp/key" -binary | encode)" > "$tmp/ask"
token=$(curl -sS --data @"$tmp/ask" "$url" | jq -r '.access_token // empty')
[ -n "$token" ] || fail "Google did not accept the service account."
printf 'Authorization: Bearer %s\n' "$token" > "$tmp/auth"

call() { curl -sS -H @"$tmp/auth" "$@"; }
said() { jq -r '.error.message // empty' <<<"$1"; }

answer=$(call -X POST -T "$1" "$API/upload/v2/$ITEM:upload")
state=$(jq -r '.uploadState // empty' <<<"$answer")
for _ in $(seq 60); do
  [ "$state" = IN_PROGRESS ] || break
  sleep "${WAIT:-5}"
  answer=$(call "$API/v2/$ITEM:fetchStatus")
  state=$(jq -r '.lastAsyncUploadState // empty' <<<"$answer")
done
[ "$state" = SUCCEEDED ] || fail "The store did not take the package (${state:-no state}). $(said "$answer")"
echo "Uploaded."

answer=$(call -X POST "$API/v2/$ITEM:publish")
state=$(jq -r '.state // empty' <<<"$answer")
[ -n "$state" ] || fail "It was uploaded, but not sent to review. $(said "$answer")"
echo "Sent to the store: $state"
