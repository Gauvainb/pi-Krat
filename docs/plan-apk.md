# Plan : Pi-Krat en application Android (APK)

Objectif : une app Android utilisable par un néophyte, sans console Google ni serveur :
cave sur le téléphone ou dans son Google Sheets, export/import JSON, ajout d'un vin par photo de
l'étiquette.

Statut : **décisions prises le 28/11/2026** (GAU-5). Rien n'est codé.

- **D1 stockage : deux sources au choix dans les Paramètres de l'APK** (PK-2.7) :
  « Sur ce téléphone » (JSON local, par défaut) et « Google Sheets » en direct avec le compte Google
  de l'utilisateur, **sans serveur** (jalon 2.5). La synchro Drive de fin de projet est abandonnée.
- **D2 complétion : rien en ligne en v1.** Photo + OCR + table AOC + validation. Code-barres abandonné
  (vignerons indépendants rarement codés, Open Food Facts lacunaire) ; clé IA personnelle plus tard,
  selon le taux de réussite mesuré en PK-3.4.
- **D3 code : dossier `app/`** dans `pi-Krat` (interface, règles métier et format JSON partagés).

**Deux éditions maintenues**, une seule interface (`pikrat/static/`) et des modules de stockage
interchangeables : l'installation locale (Docker + Google Sheets + Gemini) et l'APK. Un utilisateur
de l'installation locale ouvre la même feuille depuis l'APK ; une cave APK s'importe dans
l'installation locale (PK-1.6).

---

## Décisions (options étudiées)

| # | Question | Options | Recommandation |
|---|---|---|---|
| D1 | Stockage de l'APK | **A.** 100 % local + export/import JSON · **B.** A + synchro facultative vers un fichier Google Drive (connexion Google en un clic) · **C.** Google Sheets comme aujourd'hui | **A, conçu pour permettre B plus tard** |
| D2 | Complétion en ligne après l'OCR | code-barres + Open Food Facts seulement · + option « clé IA personnelle » (Claude ou Gemini) | code-barres d'abord, clé IA en option avancée |
| D3 | Organisation du code | dossier `app/` dans `pi-Krat` · nouveau dépôt | dossier `app/` |

Retenu : A **et** une source Google Sheets directe (proche de C, mais sans serveur ni compte de
service). Avec « Sur ce téléphone », chaque téléphone a sa cave et Gemini ne la voit pas ; avec
« Google Sheets », la feuille est partagée et Gemini la pilote, comme aujourd'hui.

---

## Choix techniques

- **Coque Android : Capacitor.** Il emballe l'interface HTML/CSS/JS existante (`pikrat/static/`)
  dans une vraie APK, avec accès à la caméra, aux fichiers, au partage et aux notifications.
  Environ 90 % de l'interface est réutilisée. Une réécriture en Kotlin ou Flutter n'apporte rien ici.
- **Source « Sur ce téléphone » : un fichier JSON** dans le stockage privé de l'app, écrit de façon atomique (fichier
  temporaire puis remplacement). Quelques centaines de lignes : SQLite est superflu.
- **Export / import** : ce même JSON, partagé via le menu Partager d'Android (Drive, mail,
  messagerie…). L'import sert aussi de sauvegarde et de changement de téléphone.
- **Format JSON** : identique aux vins renvoyés par `GET /api/wines` du serveur actuel, plus une
  version de format. La migration depuis la cave existante est donc : télécharger ce JSON, l'importer.
- **Règles métier** : validation, identité d'un vin (nom + type + région + année, sans casse ni
  accents), alertes de garde. Elles sont aujourd'hui en Python (`pikrat/cellar.py`) ; elles sont
  portées en JS (`cellar.js`) avec les cas des tests Python existants.
- **Build** : GitHub Actions compile l'APK à chaque push (gratuit pour un dépôt public) ; on
  télécharge l'artefact et on l'installe. Aucun SDK Android à installer sur le serveur.
- **Notifications de garde** : notifications locales du téléphone (remplacent le webhook
  Home Assistant).

### Module photo

1. **Photo de l'étiquette**, lue sur le téléphone par Google ML Kit (reconnaissance de texte
   latin) : gratuit, hors ligne.
2. **Analyse du texte** :
   - millésime : `19xx` / `20xx`, ou NM ;
   - appellation : comparaison avec une **table des AOC françaises embarquée** (environ 360
     entrées) → région, type probable, cépages autorisés ;
   - nom (domaine, château) : plus grandes lignes de texte de l'étiquette.
3. **Complétion** :
   - hors ligne, par la table AOC : région, cépages typiques, **garde indicative** par
     appellation et couleur ;
   - en ligne (option) : code-barres de la bouteille → Open Food Facts (gratuit, sans clé,
     couverture des vins inégale) ;
   - IA avec recherche web : seulement avec une clé fournie par l'utilisateur (une clé ne peut pas
     être cachée dans une APK distribuée).
4. **Pré-remplissage du formulaire existant** : l'utilisateur vérifie et corrige, rien n'est
   enregistré sans validation. Une garde déduite ou trouvée en ligne est affichée comme suggestion.

---

## Jalons et tickets

Chaque jalon se termine par une APK (ou une page) testable avant de passer au suivant.

### Jalon 0 : Décisions

- **PK-0.1 Trancher D1, D2, D3.** Critère : décisions notées en tête de ce document.

### Jalon 1 : App locale (testable dans un navigateur)

- **PK-1.1 Porter les règles métier en JS (`cellar.js`).**
  Validation des champs, identité d'un vin, alertes de garde (alerte au 30/06 de l'année de fin,
  fin au 31/12 de millésime + garde), lignes à vérifier.
  Critères : mêmes résultats que `pikrat/cellar.py` sur les cas de `tests/test_cellar.py`,
  tests lancés par `node --test`.
- **PK-1.2 Couche de données locale.**
  Remplace les appels `fetch` de `app.js` (`/api/wines`, delta, édition, suppression, annulation)
  par un module qui lit et écrit le JSON local avec les mêmes réponses.
  Critères : ajout, +/−, modification, suppression, annulation fonctionnent hors ligne ; l'écriture
  est atomique (une coupure en pleine écriture ne corrompt pas la base).
- **PK-1.3 Export / import JSON.**
  Critères : l'export produit un fichier daté ; l'import valide le fichier (version, champs) et
  refuse un fichier invalide sans toucher à la base ; l'import demande « remplacer ou fusionner ».
- **PK-1.4 Import depuis le serveur actuel.**
  Critère : le JSON de `GET /api/wines` s'importe tel quel.
- **PK-1.5 Écran de premier lancement.**
  Critères : cave vide → « Ajouter un vin » ou « Importer une cave » ; aucun écran technique.
- **PK-1.6 Import d'une cave APK dans l'installation locale** (remplacer ou fusionner, lignes
  « à vérifier » intouchées, aussi depuis l'assistant d'installation).

### Jalon 2 : Première APK

- **PK-2.1 Projet Capacitor** (`app/`) embarquant l'interface. Critère : l'app s'ouvre hors ligne
  sur Android.
- **PK-2.2 Build GitHub Actions.** Critère : chaque push produit une APK téléchargeable en artefact.
- **PK-2.3 Export via le menu Partager d'Android, import via le sélecteur de fichiers.**
- **PK-2.4 Notifications de garde locales.** Critère : une notification groupée par jour au plus,
  une fois par vin et par échéance (comme `pikrat/alerts.py`).
- **PK-2.5 Icône, nom, écran de démarrage.**
- **PK-2.6 Test sur les deux téléphones** (installation hors store). Critère : parcours complet OK.
- **PK-2.7 Écran « Paramètres »** : choix de la source (« Sur ce téléphone » / « Google Sheets »),
  copie de la cave lors d'un changement de source, export/import, notifications.

### Jalon 2.5 : Source Google Sheets sans serveur

- **PK-2.9 Connexion Google** : projet Google Cloud de Pi-Krat, écran de consentement publié,
  accès limité aux fichiers créés ou choisis par l'app (`drive.file`), clé de signature (PK-5.1
  avancé ici). Fait une fois par l'auteur ; l'utilisateur n'a qu'à cliquer.
- **PK-2.10 Source « Google Sheets »** : « Créer ma cave » ou « Ouvrir une cave existante »
  (sélecteur Google). Mêmes règles que le serveur (relecture avant écriture, lignes « à vérifier »
  intouchées) ; sans réseau, lecture seule.

### Jalon 3 : Photo + OCR

- **PK-3.1 Table AOC embarquée.** Appellation → région, couleurs, cépages autorisés, garde
  indicative. Source : données publiques INAO, vérifiées. Critère : fichier JSON versionné,
  couverture des AOC françaises principales.
- **PK-3.2 Prise de photo** (plugin caméra) avec cadrage de l'étiquette.
- **PK-3.3 OCR sur le téléphone** (ML Kit, texte latin), avec les positions des lignes.
- **PK-3.4 Analyse du texte** : millésime, appellation (correspondance approchée sur la table),
  nom du domaine. Critère : jeu de photos réelles de la cave avec le résultat attendu, taux de
  réussite mesuré et noté.
- **PK-3.5 Pré-remplissage du formulaire** avec indication de ce qui vient de la photo et de ce
  qui est déduit ; l'utilisateur valide.

### Jalon 4 : Complétion en ligne

- ~~**PK-4.1 Lecture du code-barres** (ML Kit) + recherche Open Food Facts.~~ Abandonné (D2). Critère : sans réseau ou
  sans résultat, l'app continue avec la complétion hors ligne.
- **PK-4.2 (si D2) Option « clé IA personnelle »** dans les réglages, stockée sur le téléphone
  uniquement.

### Jalon 5 : Store (si vente)

- ~~**PK-5.1 Signature de release**~~ : avancé au jalon 2.5.
- **PK-5.2 Compte Google Play** (25 $ une fois), fiche du store, captures.
- **PK-5.3 Politique de confidentialité** (caméra, données locales, appels réseau éventuels).
- ~~**PK-5.4 Synchro Google Drive**~~ : remplacé par la source Google Sheets (PK-2.10).

---

## Risques

- **OCR sur étiquettes de vin** : écritures gothiques, dorées ou cursives mal lues. Appellation et
  année généralement bien lues, nom du domaine moins. Le réglage de PK-3.4 demande des photos de
  vraies bouteilles.
- **Table AOC** : plus gros travail du jalon 3 ; données à vérifier, garde indicative seulement.
- **Source « Sur ce téléphone »** : sans Google Sheets, les deux téléphones divergent ; l'app doit
  orienter vers la source Google Sheets pour une cave à deux.
- **Sélecteur Google dans l'APK** : composant web, à valider tôt dans Capacitor ; sans lui, seule
  « Créer ma cave » est possible.
- **Écran de consentement Google** : en mode test, 100 testeurs et reconnexion tous les 7 jours ;
  à publier avant d'ouvrir l'app.
- **Licence PolyForm Noncommercial** : l'auteur peut vendre ; des tiers ne peuvent pas forker
  pour vendre.
