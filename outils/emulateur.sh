#!/bin/sh
# Teste l'APK proposée par outils/apk.sh dans l'émulateur Android (conteneur pikrat-android,
# démarré par l'utilisateur) : installation, lancement, capture d'écran et messages de l'appli.
# Usage : outils/emulateur.sh [--propre]   (--propre : désinstalle d'abord, la cave de l'émulateur est perdue)
#         outils/emulateur.sh --test        (installation propre + parcours complet outils/test-android.cjs)
set -eu
APK=$(ls "$HOME"/pikrat-apk/*.apk | head -1)  # version release, celle des utilisateurs
# Le parcours automatique pilote la WebView : il lui faut la version débogable (même signature).
[ "${1:-}" = "--test" ] && APK="$HOME/pikrat-apk/debug/app-debug.apk"
E="docker exec pikrat-android"
docker cp "$APK" pikrat-android:/tmp/pikrat.apk
case "${1:-}" in --propre|--test) $E adb uninstall fr.pikrat.app >/dev/null 2>&1 || true ;; esac
$E adb install -r /tmp/pikrat.apk | tail -1
$E adb shell am force-stop fr.pikrat.app
$E adb logcat -c
$E adb shell monkey -p fr.pikrat.app -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 10
$E adb exec-out screencap -p > /tmp/pikrat-emulateur.png
echo "Capture : /tmp/pikrat-emulateur.png"
$E adb logcat -d | grep -E "Capacitor/Console|E Capacitor" | grep -vE "Line (334|350) - Msg" | tail -20 || true

if [ "${1:-}" = "--test" ]; then
  # adb de l'émulateur exposé au serveur, pour piloter l'appli avec Playwright (mode Android)
  $E pgrep -f "TCP-LISTEN:5038" >/dev/null || docker exec -d pikrat-android socat TCP-LISTEN:5038,fork,reuseaddr TCP:127.0.0.1:5037
  sleep 1
  ADB_HOST=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' pikrat-android) \
    NODE_PATH=$(npm root -g) node "$(dirname "$0")/test-android.cjs"
fi
