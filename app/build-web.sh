#!/bin/sh
# Construit l'édition « Sur ce téléphone » dans app/www : l'interface commune, réglée sur la cave
# enregistrée dans l'appareil. Servira aussi de dossier web à l'APK.
set -eu
cd "$(dirname "$0")/.."
rm -rf app/www
cp -r pikrat/static app/www
sed -i 's/<html lang="fr" data-theme="dark">/<html lang="fr" data-theme="dark" data-edition="local">/' app/www/index.html
grep -q 'data-edition="local"' app/www/index.html || { echo "index.html : balise <html> inattendue" >&2; exit 1; }
# Pas de serveur dans l'APK, donc pas d'en-tête CSP : même politique en <meta> (frame-ancestors n'y
# est pas permis), plus les deux adresses Google de la source « Google Sheets ».
CSP="default-src 'self'; img-src 'self' data:; connect-src 'self' https://sheets.googleapis.com https://oauth2.googleapis.com; base-uri 'none'; form-action 'self'"
sed -i "s|<meta charset=\"UTF-8\">|<meta charset=\"UTF-8\">\n  <meta http-equiv=\"Content-Security-Policy\" content=\"$CSP\">|" app/www/index.html
grep -q 'Content-Security-Policy' app/www/index.html || { echo "index.html : CSP non ajoutée" >&2; exit 1; }
# Version affichée dans Paramètres : date + commit (« 2026-11-28 · 1a2b3c4 »).
VERSION="$(date +%Y-%m-%d) · $(git rev-parse --short HEAD 2>/dev/null || echo local)"
sed -i "s|<meta charset=\"UTF-8\">|<meta charset=\"UTF-8\">\n  <meta name=\"pikrat-version\" content=\"$VERSION\">|" app/www/index.html
# Cœur de Capacitor (module autonome), chargé à la demande par native.js dans l'APK seulement.
CORE=app/node_modules/@capacitor/core/dist/index.js
[ -f "$CORE" ] && cp "$CORE" app/www/capacitor-core.js || true
cp app/node_modules/qrcode-generator/dist/qrcode.mjs app/www/qrcode.mjs  # QR du partage de cave (licence MIT)
