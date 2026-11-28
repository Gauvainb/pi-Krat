#!/bin/sh
# Régénère les icônes et l'écran de démarrage Android à partir de icone.svg.
# Rendu des PNG : Chromium (Playwright) ; tailles Android : @capacitor/assets (Node 22, via Docker).
set -eu
cd "$(dirname "$0")"
NODE_PATH=$(npm root -g) node rendu.cjs icone.svg .
docker run --rm -u "$(id -u):$(id -g)" -v /etc/passwd:/etc/passwd:ro -e HOME=/tmp -e npm_config_cache=/tmp/npm \
  -v "$(cd .. && pwd):/app" -w /app node:22 npx -y @capacitor/assets@4.0.0 generate --android --assetPath assets \
  --iconBackgroundColor '#1d1b1e' --iconBackgroundColorDark '#1d1b1e' \
  --splashBackgroundColor '#1d1b1e' --splashBackgroundColorDark '#1d1b1e'
