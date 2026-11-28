// Fonctions du téléphone (APK seulement). Le cœur de Capacitor n'est chargé que dans l'APK :
// l'installation locale et l'aperçu dans un navigateur ne le téléchargent jamais.

export const isNative = () => Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

let core = null;

/** Plugin natif Capacitor (« Filesystem », « Share »…). */
export async function plugin(name) {
  core = core || await import("./capacitor-core.js");
  return core.registerPlugin(name);
}
