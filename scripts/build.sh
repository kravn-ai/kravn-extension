#!/bin/bash
# Compila el programa puente y trae el panel ya compilado de ../kravn-core.
set -euo pipefail
cd "$(dirname "$0")/.."
FROM=../kravn-core/dist
[ -f "$FROM/web/panel/kravn_panel_bg.wasm" ] || { echo "Falta compilar lo compartido: ../kravn-core/scripts/build.sh"; exit 1; }
cargo build --release
rm -rf extension/kravn
mkdir -p extension/kravn
cp -R "$FROM/web/panel" "$FROM/web/panel.css" "$FROM/web/theme.css" "$FROM/web/boot.js" "$FROM/locales" extension/kravn/
echo "Listo. Falta: target/release/kravn-browser install, y recargar la extensión en el navegador"
