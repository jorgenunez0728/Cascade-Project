#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# KIA EmLab — Firebase Hosting deploy
# Builds the unified HTML, assembles a dist/ folder with everything
# Firebase Hosting needs (icons, manifest, sw.js), then deploys.
#
# Usage:
#   ./deploy.sh           # builds and deploys to default channel (live)
#   ./deploy.sh --dry     # builds dist/ but skips firebase deploy
#   ./deploy.sh preview   # deploys to a "preview" channel for staging
# ═══════════════════════════════════════════════════════════════

set -e

DIR="$(cd "$(dirname "$0")" && pwd)"
DIST="$DIR/dist"
MODE="${1:-live}"

echo ">> Building unified HTML..."
bash "$DIR/build.sh"

echo ">> Assembling dist/ folder..."
rm -rf "$DIST"
mkdir -p "$DIST"

# Hosted as index.html so manifest's start_url=./index.html works seamlessly
cp "$DIR/kia-emlab-unified.html" "$DIST/index.html"
cp "$DIR/manifest.json" "$DIST/"
# v15.6: el SW desplegado es el ARTEFACTO versionado (sw.build.js), nunca el
# fuente con placeholder — si no, el SW sale byte-idéntico y los dispositivos
# jamás reciben la actualización
if [ ! -f "$DIR/sw.build.js" ]; then
    echo "!! sw.build.js no existe — build.sh no corrió o falló"; exit 1
fi
if grep -q "__BUILD_VERSION__" "$DIR/sw.build.js"; then
    echo "!! sw.build.js aún contiene el placeholder — build inválido"; exit 1
fi
cp "$DIR/sw.build.js" "$DIST/sw.js"
cp -r "$DIR/icons" "$DIST/"
# [2.28.1] Chart.js se sirve desde el sitio (no se incrusta en el HTML, para no
# engordar el arranque): el bundle lo pide como vendor/chart.umd.min.js.
mkdir -p "$DIST/vendor"
cp "$DIR/vendor/chart.umd.min.js" "$DIST/vendor/"
# [3.42.0] El lector de la foto del ICMS: se baja solo cuando alguien lo usa.
cp -r "$DIR/vendor/tess" "$DIST/vendor/"
# [3.43.0] El lector de códigos QR, y la página que se baja para la PC de VETS.
cp -r "$DIR/vendor/zxing" "$DIST/vendor/"
cp "$DIR/vets-qr.html" "$DIST/"

echo "   dist/ contents:"
ls -1 "$DIST"
du -sh "$DIST" | awk '{print "   total: "$1}'

if [ "$MODE" = "--dry" ]; then
    echo ">> Dry run — skipping firebase deploy. dist/ ready for manual upload."
    exit 0
fi

# Firebase CLI must be authenticated and a firebase.json must exist with "hosting": { "public": "dist" }
if ! command -v firebase &> /dev/null; then
    echo "!! firebase CLI not found. Install with: npm install -g firebase-tools"
    echo "   Then run:   firebase login   &&   firebase init hosting"
    exit 1
fi

if [ ! -f "$DIR/firebase.json" ]; then
    echo "!! firebase.json not found. Initialize with: firebase init hosting"
    echo "   Public directory: dist"
    echo "   Single-page app: No"
    exit 1
fi

if [ "$MODE" = "preview" ]; then
    echo ">> Deploying to preview channel..."
    firebase hosting:channel:deploy preview --only hosting
else
    echo ">> Deploying to live..."
    firebase deploy --only hosting
fi
