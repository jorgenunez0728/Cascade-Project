#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# KIA EmLab — Build Script
# Generates a single unified HTML file from modular sources
# Usage: ./build.sh
# Output: kia-emlab-unified.html (offline-ready, single file)
# ═══════════════════════════════════════════════════════════════

set -e

OUTPUT="kia-emlab-unified.html"
DIR="$(cd "$(dirname "$0")" && pwd)"

# [Fase 4.3] Build timestamp for cache versioning (YYYYMMDDHHmm)
BUILD_TS=$(date +"%Y%m%d%H%M")

echo "Building $OUTPUT (build $BUILD_TS)..."

# [3.43.0] La página de la PC de VETS: lleva el mismo lector y el mismo formato que la plataforma.
node "$DIR/tools/vets-qr/build.node.js"

cat > "$DIR/$OUTPUT" <<'HEADER'
<!DOCTYPE html>
<html lang="es" class="booting">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Kia EmLab — Plataforma Integrada</title>

    <!-- [R3-M1] PWA Meta -->
    <link rel="manifest" href="manifest.json">
    <meta name="theme-color" content="#0b1a24">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="EmLab">
    <link rel="apple-touch-icon" href="icons/icon-192.png">
    <link rel="apple-touch-icon" sizes="192x192" href="icons/icon-192.png">
    <link rel="apple-touch-icon" sizes="512x512" href="icons/icon-512.png">
    <link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">
    <link rel="icon" type="image/png" sizes="512x512" href="icons/icon-512.png">

    <!-- [Fase 4.2] CDN Preconnect hints for faster resource loading -->
    <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
    <link rel="preconnect" href="https://unpkg.com" crossorigin>
    <link rel="preconnect" href="https://www.gstatic.com" crossorigin>
    <!-- [3.24.1] La firma ya no viene del CDN: el lienzo es propio (js/signatures.js). -->
    <!--JSPDF_INLINE_PLACEHOLDER-->
    <!-- [2.28.1] Chart.js VENDORIZADO, por el mismo motivo que jsPDF: la red del trabajo
         bloquea CDNs, y sin Chart.js toda gráfica (Control SPC incluida) salía en blanco
         sin decir nada. El plugin de zoom se retiró: ninguna gráfica lo configuraba. -->
    <script src="vendor/chart.umd.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js" defer></script>
    <script src="https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js" defer></script>

    <!-- Alpine.js se incrusta al FINAL del body (ver ALPINE_INLINE_PLACEHOLDER):
         no puede ir aquí porque su build de CDN no espera al DOM por sí mismo
         (depende del atributo defer) y en el bundle correría antes del body. -->

    <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>

    <style>
HEADER

# Inline CSS
cat "$DIR/styles.css" >> "$DIR/$OUTPUT"

echo "    </style>" >> "$DIR/$OUTPUT"
echo "</head>" >> "$DIR/$OUTPUT"
echo "" >> "$DIR/$OUTPUT"

# Extract body content from index.html (between <body> and the script tags)
# We use sed to get everything between <body> and the JS module comment
sed -n '/<body>/,/<!-- JS Modules/{ /<!-- JS Modules/d; p; }' "$DIR/index.html" >> "$DIR/$OUTPUT"

# Inline all JS modules into a single <script> block
echo "<script>" >> "$DIR/$OUTPUT"

for jsfile in app.js uiflow.js cop15.js arbol.js inventory.js cuarto.js sitio.js ronda.js hoja.js conslist.js archivo.js testplan.js bloques.js resumen.js reglas.js panel.js projects.js auth.js signatures.js firebase-sync.js envivo.js cop_validator.js copreport.js cophq.js copeu.js homolog.js icmsfoto.js vets.js vetsqr.js historico.js review.js opcards.js pasos.js handoff.js ficha.js relevo.js momentos.js diaria.js normas.js digest.js xlsxw.js bugreport.js; do
    echo "" >> "$DIR/$OUTPUT"
    # [2.10.0] Marca de módulo: de aquí sale el mapa de líneas del reporte de fallas.
    echo "// @@module js/$jsfile" >> "$DIR/$OUTPUT"
    cat "$DIR/js/$jsfile" >> "$DIR/$OUTPUT"
    echo "" >> "$DIR/$OUTPUT"
done

echo "</script>" >> "$DIR/$OUTPUT"
echo "" >> "$DIR/$OUTPUT"
# Marcador: Alpine se inyecta aquí DESPUÉS del strip de console.* (ver más abajo).
# Va al final del body para replicar la semántica de `defer` — su build de CDN no
# espera al DOM por sí mismo — y después de los scripts de la app, que registran
# el listener `alpine:init` del que depende panelAlpineComponent.
echo "<!--ALPINE_INLINE_PLACEHOLDER-->" >> "$DIR/$OUTPUT"
echo "</body>" >> "$DIR/$OUTPUT"
echo "</html>" >> "$DIR/$OUTPUT"

# ═══════════════════════════════════════════════════════════════
# [Fase 4.4] Strip console.log, console.warn, and console.error
# from production build.
# Uses perl for robust handling of multi-line console statements
# (e.g., console.log('foo',\n  bar); spanning multiple lines).
# NOTE: Only strips from unified file, source files are untouched.
# ═══════════════════════════════════════════════════════════════
echo "Stripping console.log/warn/error from production build..."
# Replace with void 0 instead of deleting to avoid breaking if-without-braces patterns.
# [2.10.0] Conserva los saltos de línea de la llamada quitada: si no, todo lo que va
# después se recorre hacia arriba y el mapa de líneas del reporte de fallas mentiría.
perl -0777 -i -pe 's/(console\.(log|warn|error)\s*\((?:[^()]*|\((?:[^()]*|\([^()]*\))*\))*\)\s*;?)/"void 0;" . ("\n" x ($1 =~ tr|\n||))/gse' "$DIR/$OUTPUT"

# ═══════════════════════════════════════════════════════════════
# Inyectar Alpine (vendorizado) — DESPUÉS del strip de console.*
# El strip corre sobre todo el archivo con una regex; aplicarlo a código
# minificado de terceros puede romperlo (p. ej. `x?console.warn(a):b`
# quedaría como `x?void 0;:b`, que es un error de sintaxis).
# ═══════════════════════════════════════════════════════════════
echo "Inlining vendor/jspdf.umd.min.js (after console strip)..."
python3 - "$DIR/$OUTPUT" "$DIR/vendor/jspdf.umd.min.js" <<'PYEOF'
import sys
out_path, lib_path = sys.argv[1], sys.argv[2]
with open(lib_path, encoding='utf-8') as f:
    lib = f.read()
with open(out_path, encoding='utf-8') as f:
    html = f.read()
marker = '<!--JSPDF_INLINE_PLACEHOLDER-->'
if marker not in html:
    sys.exit('ERROR: marcador de jsPDF no encontrado en el bundle')
html = html.replace(marker, '<script>\n' + lib + '\n</script>')
with open(out_path, 'w', encoding='utf-8') as f:
    f.write(html)
PYEOF

echo "Inlining vendor/alpine.min.js (after console strip)..."
python3 - "$DIR/$OUTPUT" "$DIR/vendor/alpine.min.js" <<'PYEOF'
import sys
out_path, alpine_path = sys.argv[1], sys.argv[2]
with open(alpine_path, encoding='utf-8') as f:
    alpine = f.read()
with open(out_path, encoding='utf-8') as f:
    html = f.read()
marker = '<!--ALPINE_INLINE_PLACEHOLDER-->'
if marker not in html:
    sys.exit('ERROR: marcador de Alpine no encontrado en el bundle')
html = html.replace(marker, '<script>\n' + alpine + '\n</script>')
with open(out_path, 'w', encoding='utf-8') as f:
    f.write(html)
PYEOF

# ═══════════════════════════════════════════════════════════════
# [2.10.0] Mapa de líneas del bundle → archivo fuente, para el reporte de fallas.
# Va DESPUÉS de todo lo que agrega líneas (jsPDF en <head>, Alpine al final) y se
# escribe en UNA sola línea (/*__BUG_LINE_MAP__*/null), así que no mueve nada.
# ═══════════════════════════════════════════════════════════════
echo "Writing the bundle line map (bug reports)..."
python3 - "$DIR/$OUTPUT" "$DIR/js" <<'PYEOF'
import sys, json, os
out_path, js_dir = sys.argv[1], sys.argv[2]
with open(out_path, encoding='utf-8') as f:
    html = f.read()
lines = html.split('\n')
mods, tag = [], None
for i, l in enumerate(lines):
    if l.startswith('// @@module js/'):
        name = l[len('// @@module '):].strip()
        with open(os.path.join(js_dir, name[3:]), encoding='utf-8') as f:
            src = f.read()
        n = src.count('\n') + (0 if src.endswith('\n') else 1)
        start = i + 2                      # 1-based: la línea después de la marca
        mods.append([start, name, start + n - 1])
        if tag is None:
            j = i
            while j >= 0 and lines[j].strip() != '<script>':
                j -= 1
            tag = j + 1                    # 1-based
if not mods or tag is None:
    sys.exit('ERROR: no se encontraron las marcas @@module del bundle')
marker = '/*__BUG_LINE_MAP__*/null'
if html.count(marker) != 1:
    sys.exit('ERROR: marcador BUG_LINE_MAP no encontrado (o repetido)')
html = html.replace(marker, json.dumps({'tag': tag, 'mods': mods}, separators=(',', ':')))
with open(out_path, 'w', encoding='utf-8') as f:
    f.write(html)
print('  %d módulos, <script> en la línea %d' % (len(mods), tag))
PYEOF

# ═══════════════════════════════════════════════════════════════
# [Fase 4.1] Optional minification with terser
# Install: npm install -g terser
# This step is skipped if terser is not available
# ═══════════════════════════════════════════════════════════════
if command -v terser &> /dev/null; then
    echo "Terser found — minifying JS in unified build..."
    # Extract JS between <script> and </script>, minify, replace
    # For now, this is a placeholder — full implementation would extract,
    # minify, and re-inject the JS block. The console stripping above
    # provides the primary size reduction.
    echo "  (terser minification not yet wired — console stripping applied)"
else
    echo "Terser not found — skipping JS minification (install: npm install -g terser)"
fi

# ═══════════════════════════════════════════════════════════════
# [Fase 4.3 → v15.6] Service worker versionado a ARTEFACTO (sw.build.js).
# Nunca se hace sed -i sobre el fuente: un build interrumpido dejaba el
# timestamp pegado en sw.js, el sed dejaba de encontrar el placeholder y
# TODOS los deploys salían con el mismo SW (los dispositivos no volvían a
# actualizarse). El guard aborta si el placeholder se pierde.
# ═══════════════════════════════════════════════════════════════
if ! grep -q "__BUILD_VERSION__" "$DIR/sw.js"; then
    echo "ERROR: sw.js perdió el placeholder __BUILD_VERSION__ — restaurar antes de construir." >&2
    exit 1
fi
echo "Generating sw.build.js with build version ${BUILD_TS}..."
sed "s/__BUILD_VERSION__/${BUILD_TS}/g" "$DIR/sw.js" > "$DIR/sw.build.js"

# ═══════════════════════════════════════════════════════════════
# Inject build version into the unified HTML (replaces APP_BUILD
# placeholder embedded in app.js / firebase-sync.js sections)
# ═══════════════════════════════════════════════════════════════
sed -i "s/__BUILD_VERSION__/${BUILD_TS}/g" "$DIR/$OUTPUT"
# [2.10.0] Commit del build: el reporte de fallas enlaza la línea exacta del código que corría.
APP_COMMIT_SHA=$(git -C "$DIR" rev-parse HEAD 2>/dev/null || echo "")
sed -i "s/__APP_COMMIT__/${APP_COMMIT_SHA}/g" "$DIR/$OUTPUT"

LINES=$(wc -l < "$DIR/$OUTPUT")
SIZE=$(du -h "$DIR/$OUTPUT" | cut -f1)
echo "Done! $OUTPUT — $LINES lines, $SIZE"

# [R3-M1] PWA files listos (manifest.json en el repo; sw.build.js generado arriba)
echo "PWA files (manifest.json, sw.build.js) ready."

# ═══════════════════════════════════════════════════════════════
# Publish version to Firebase so stations can detect the update.
# Extracts API key and project ID from the freshly-built HTML so
# no secrets need to live in the build script itself.
# ═══════════════════════════════════════════════════════════════
# Match both JSON format ("apiKey":"val") and JS object literal format (apiKey: "val")
FIREBASE_API_KEY=$(grep -oE '(apiKey: *"|"apiKey":")[^"]+' "$DIR/$OUTPUT" | head -1 | grep -oE '"[^"]+$' | tr -d '"')
FIREBASE_PROJECT=$(grep -oE '(projectId: *"|"projectId":")[^"]+' "$DIR/$OUTPUT" | head -1 | grep -oE '"[^"]+$' | tr -d '"')
# v15.6: URL informativa de la app hosteada (el banner actualiza in-place con
# fbApplyUpdate; ya no descarga el HTML crudo de GitHub)
GH_RAW_URL="https://kia-emlab-test-system.web.app/"

# [2.3.0] SKIP_PUBLISH=1 compila SIN tocar producción (verificación local). Antes la receta
# era apuntar HTTPS_PROXY a un puerto muerto, pero curl lee primero `https_proxy` en
# minúsculas y en algunos entornos la publicación salía de todos modos.
if [ -n "$SKIP_PUBLISH" ]; then
    echo "SKIP_PUBLISH: no se publica la versión en Firebase (build local de verificación)."
elif [ -n "$FIREBASE_API_KEY" ] && [ -n "$FIREBASE_PROJECT" ] && [ "$FIREBASE_PROJECT" != "YOUR_PROJECT_ID" ]; then
    TS_ISO=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH \
      "https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents/app/version?key=${FIREBASE_API_KEY}&updateMask.fieldPaths=build&updateMask.fieldPaths=downloadUrl&updateMask.fieldPaths=publishedAt" \
      -H "Content-Type: application/json" \
      -d "{\"fields\":{\"build\":{\"stringValue\":\"${BUILD_TS}\"},\"downloadUrl\":{\"stringValue\":\"${GH_RAW_URL}\"},\"publishedAt\":{\"stringValue\":\"${TS_ISO}\"}}}")
    if [ "$HTTP_CODE" = "200" ]; then
        echo "Version ${BUILD_TS} publicada en Firebase (app/version)."
    else
        echo "Warning: no se pudo publicar version en Firebase (HTTP ${HTTP_CODE}). Las estaciones no recibirán notificación de actualización."
    fi
else
    echo "Firebase no configurado — omitiendo publicación de versión."
fi

# (v15.6: ya no hay restauración de sw.js — el fuente nunca se toca; el
#  timestamp vive solo en el artefacto sw.build.js)
