// Fonctions du téléphone (APK seulement). Le cœur de Capacitor n'est chargé que dans l'APK :
// l'installation locale et l'aperçu dans un navigateur ne le téléchargent jamais.

export const isNative = () => Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

let core = null;

/**
 * Plugin natif Capacitor (« Filesystem », « Share »…).
 * Le plugin est un Proxy qui répond à n'importe quel nom, y compris « then » : renvoyé tel quel par
 * une fonction async, `await` le prendrait pour une promesse et appellerait « then » côté Android
 * (« Filesystem.then() is not implemented »), ce qui bloque pour toujours. On masque donc « then ».
 */
export async function plugin(name) {
  core = core || await import("./capacitor-core.js");
  const native = core.registerPlugin(name);
  return new Proxy(native, { get: (target, key) => (key === "then" ? undefined : target[key]) });
}
