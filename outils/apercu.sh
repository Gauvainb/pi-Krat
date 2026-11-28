#!/bin/sh
# Aperçu d'une branche, pour tester une PR avant de la fusionner. Lance deux conteneurs jetables :
#   :8091  édition installation locale (serveur), données FICTIVES, aucun accès à Google
#   :8092  édition « Sur ce téléphone » (cave enregistrée dans le navigateur)
# Usage : outils/apercu.sh <branche> [scénario]   (scénarios : voir python3 -m pikrat.preview -h)
#         outils/apercu.sh --stop
set -eu
DEPOT=$(cd "$(dirname "$0")/.." && pwd)
COPIE="$HOME/pikrat-apercu"
IMAGE=pikrat:local

docker rm -f pikrat-apercu-serveur pikrat-apercu-local >/dev/null 2>&1 || true
if [ "${1:-}" = "--stop" ]; then
  git -C "$DEPOT" worktree remove --force "$COPIE" 2>/dev/null || true
  echo "Aperçu arrêté."
  exit 0
fi
BRANCHE=${1:?usage : outils/apercu.sh <branche> [scénario]}
SCENARIO=${2:-demo}

git -C "$DEPOT" fetch -q origin "$BRANCHE" 2>/dev/null || true
REF=$(git -C "$DEPOT" rev-parse --verify -q "origin/$BRANCHE" || git -C "$DEPOT" rev-parse --verify "$BRANCHE")
if [ -d "$COPIE" ]; then
  git -C "$COPIE" checkout -q --detach "$REF"
else
  git -C "$DEPOT" worktree add -q --detach "$COPIE" "$REF"
fi
[ -x "$COPIE/app/build-web.sh" ] && sh "$COPIE/app/build-web.sh"

HOTES="localhost,127.0.0.1,$(hostname),$(hostname -I | tr ' ' ',' | sed 's/,$//')"
docker run -d --name pikrat-apercu-serveur --restart no --no-healthcheck --user "$(id -u):$(id -g)" -p 8091:8765 --read-only --tmpfs /tmp \
  -v "$COPIE:/app:ro" -w /app "$IMAGE" \
  python -m pikrat.preview --scenario "$SCENARIO" --host 0.0.0.0 --port 8765 --allowed-hosts "$HOTES" >/dev/null
if [ -d "$COPIE/app/www" ]; then
  docker run -d --name pikrat-apercu-local --restart no --no-healthcheck --user "$(id -u):$(id -g)" -p 8092:8000 --read-only --tmpfs /tmp \
    -v "$COPIE/app/www:/www:ro" "$IMAGE" python -m http.server 8000 --directory /www >/dev/null
fi
IP=$(hostname -I | cut -d' ' -f1)
echo "Branche $BRANCHE ($(git -C "$COPIE" log --oneline -1))"
echo "  installation locale (données fictives) : http://$IP:8091"
[ -d "$COPIE/app/www" ] && echo "  sur ce téléphone                       : http://$IP:8092"
echo "Arrêt : outils/apercu.sh --stop"
