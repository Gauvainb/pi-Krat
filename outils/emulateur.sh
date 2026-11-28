#!/bin/sh
# Teste l'APK proposée par outils/apk.sh dans l'émulateur Android (conteneur pikrat-android,
# démarré par l'utilisateur) : installation, lancement, capture d'écran et messages de l'appli.
# Usage : outils/emulateur.sh [--propre]   (--propre : désinstalle d'abord, la cave de l'émulateur est perdue)
set -eu
APK=$(ls "$HOME"/pikrat-apk/*.apk | head -1)
E="docker exec pikrat-android"
docker cp "$APK" pikrat-android:/tmp/pikrat.apk
[ "${1:-}" = "--propre" ] && $E adb uninstall fr.pikrat.app >/dev/null 2>&1 || true
$E adb install -r /tmp/pikrat.apk | tail -1
$E adb shell am force-stop fr.pikrat.app
$E adb logcat -c
$E adb shell monkey -p fr.pikrat.app -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 10
$E adb exec-out screencap -p > /tmp/pikrat-emulateur.png
echo "Capture : /tmp/pikrat-emulateur.png"
$E adb logcat -d | grep -E "Capacitor/Console|E Capacitor" | grep -vE "Line (334|350) - Msg" | tail -20 || true
