#!/bin/sh
# Récupère l'APK construite par GitHub Actions pour une branche et la propose au téléchargement
# sur le réseau local (port 8093), pour l'installer sur un téléphone.
# Usage : outils/apk.sh <branche>     outils/apk.sh --stop
set -eu
DOSSIER="$HOME/pikrat-apk"
docker rm -f pikrat-apk >/dev/null 2>&1 || true
[ "${1:-}" = "--stop" ] && { echo "Téléchargement arrêté."; exit 0; }
BRANCHE=${1:?usage : outils/apk.sh <branche>}
RUN=$(gh run list -R Gauvainb/pi-Krat -w apk -b "$BRANCHE" -s success -L 1 --json databaseId,headSha -q '.[0] | "\(.databaseId) \(.headSha)"')
[ -n "$RUN" ] || { echo "Pas encore d'APK réussie pour $BRANCHE." >&2; exit 1; }
set -- $RUN
mkdir -p "$DOSSIER" && find "$DOSSIER" -mindepth 1 -delete  # dossier gardé : l'émulateur le voit toujours
gh run download "$1" -R Gauvainb/pi-Krat -n pikrat-apk -D "$DOSSIER"
VERSION=$(echo "$2" | cut -c1-7)
# Artefact : release/app-release.apk (pour le téléphone) et debug/app-debug.apk (émulateur, débogable).
mv "$DOSSIER/release/app-release.apk" "$DOSSIER/pikrat-$VERSION.apk" && rmdir "$DOSSIER/release"
cat > "$DOSSIER/index.html" <<HTML
<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Pi-Krat APK de test</title><body style="font:18px sans-serif;padding:24px">
<h1>Pi-Krat : APK de test</h1><p>Branche <b>$BRANCHE</b>, version <b>$VERSION</b>.</p>
<p><a href="pikrat-$VERSION.apk" style="font-size:22px">Télécharger l'APK</a></p>
<p>Android demandera d'autoriser l'installation depuis ce navigateur.</p>
HTML
chmod -R a+rX "$DOSSIER"
docker run -d --name pikrat-apk --restart no --no-healthcheck --user "$(id -u):$(id -g)" --read-only --tmpfs /tmp \
  -p 8093:8000 -v "$DOSSIER:/www:ro" pikrat:local python -m http.server 8000 --directory /www >/dev/null
echo "APK $BRANCHE ($VERSION) : http://$(hostname -I | cut -d' ' -f1):8093"
