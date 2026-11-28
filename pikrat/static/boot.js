// Filet de sécurité au démarrage : si l'interface ne s'affiche pas (erreur au chargement d'un
// module, fonction absente du navigateur…), la cause s'affiche au lieu d'une page vide.
(function () {
  var errors = [];
  function remember(message) { if (errors.length < 3) errors.push(String(message).slice(0, 300)); }
  window.addEventListener("error", function (event) { remember(event.message || event.error); });
  window.addEventListener("unhandledrejection", function (event) {
    remember(event.reason && event.reason.message ? event.reason.message : event.reason);
  });
  setTimeout(function () {
    var shown = document.querySelector(".state-view.active, #viewList:not([hidden]), #viewSetup:not([hidden])");
    if (shown) return;
    var box = document.createElement("div");
    box.className = "state-view active";
    var title = document.createElement("h2");
    title.className = "state-title";
    title.textContent = "Pi-Krat n'a pas pu démarrer";
    var text = document.createElement("p");
    text.className = "state-desc";
    text.textContent = "Étape : " + (window.pikratStep || "chargement de l'interface") + ". "
      + (errors.length ? "Détail : " + errors.join(" | ") : "Aucune erreur signalée.");
    box.appendChild(title);
    box.appendChild(text);
    document.querySelector(".app-viewport").appendChild(box);
  }, 12000);  // après le délai maximal d'un appel au téléphone (8 s)
})();
