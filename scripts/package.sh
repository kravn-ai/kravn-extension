#!/bin/bash
# Arma los paquetes de la extensión en out/, con lo que dejó scripts/build.sh:
#   kravn-extension.zip        para cargarla descomprimida
#   store/kravn-store-X.zip    para subir a la tienda de Chrome
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f extension/kravn/panel/kravn_panel_bg.wasm ] || { echo "Falta compilar: scripts/build.sh"; exit 1; }
mkdir -p out/store
rm -f out/kravn-extension.zip out/store/*.zip
(cd extension && zip -qrX ../out/kravn-extension.zip . -x '.*' -x '*/.*')

# La tienda rechaza `key`: la identidad de la extensión la pone ella.
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -R extension/. "$stage"
version=$(python3 - "$stage/manifest.json" <<'P'
import json, sys
path = sys.argv[1]
manifest = json.load(open(path, encoding="utf-8"))
manifest.pop("key", None)
json.dump(manifest, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(manifest["version"])
P
)
store="$PWD/out/store/kravn-store-$version.zip"
(cd "$stage" && zip -qrX "$store" . -x '.*' -x '*/.*')
echo "Listo: out/kravn-extension.zip y ${store#"$PWD/"}"
