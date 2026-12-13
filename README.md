# 🍷 Pi-Krat

**La cave à vin du foyer, sur votre téléphone ou dans un Google Sheets, pilotable à la voix avec Gemini.**

Pi-Krat suit la cave de la maison : combien de bouteilles, de quoi, et lesquelles boire avant la fin
de leur garde. Deux éditions, la même interface :

- **[Application Android](#application-android)** : rien à installer d'autre. La cave reste sur le
  téléphone, ou vit dans **un Google Sheets qui vous appartient**, partagé avec un proche par QR code.
- **[Installation à la maison](#installation-à-la-maison)** (Docker) : un petit serveur sur votre
  réseau, la cave dans votre Google Sheets, des alertes via Home Assistant.

Dans les deux cas, avec Google Sheets, Gemini peut modifier la cave depuis un téléphone
(« j'ai ouvert le Riesling ce soir »).

**Dernière version : [v1.1](https://github.com/Gauvainb/pi-Krat/releases/latest).**

<p align="center">
  <img src="docs/mobile.png" width="300" alt="Pi-Krat sur mobile : liste des vins, stock et alertes de garde">
  &nbsp;&nbsp;
  <img src="docs/fiche.png" width="300" alt="Fiche d'un vin : type, région, plusieurs cépages, garde">
  &nbsp;&nbsp;
  <img src="docs/repartition.png" width="300" alt="Répartition des bouteilles par type, région et millésime">
</p>

## Pourquoi Pi-Krat ?

Les applis de cave à vin se ressemblent : un inventaire, des millésimes, des statistiques. Pi-Krat
fait tout ça, mais part d'une autre idée : **votre cave vous appartient, et elle doit rester utilisable
sans l'appli.**

- **Vos données restent chez vous.** La cave vit dans votre propre Google Sheets, ou seulement sur
  votre téléphone. Pas de serveur d'éditeur, pas d'abonnement qui garde vos bouteilles en otage : si
  Pi-Krat disparaît demain, il vous reste un tableau que vous ouvrez partout, et un export JSON.
- **Gérez votre cave à la voix.** Comme la cave est un Google Sheets, Gemini peut la modifier depuis
  votre téléphone : « j'ai ouvert le Chablis 2013 », « ajoute 6 bouteilles de Saint-Joseph 2020 ».
  Pas besoin d'ouvrir l'appli pour noter une bouteille débouchée à table.
- **À deux sur la même cave.** Un QR code suffit pour que votre conjoint ou un proche partage la même
  cave sur son téléphone, sans compte à créer. Les modifications de l'un apparaissent chez l'autre.
- **Aucun compte, rien de collecté par Pi-Krat.** Pas d'inscription, pas de publicité, pas de
  statistiques d'usage : Pi-Krat n'a aucun serveur qui recevrait vos données. Le détail, y compris
  ce que font Google et Android, est dans [Confidentialité](#confidentialité).
- **Le tableau reste lisible par un humain.** Une ligne par vin, des colonnes en français : vous
  pouvez corriger, trier ou imprimer la cave directement dans Sheets, Pi-Krat s'y retrouve.
- **Libre et auto-hébergeable.** Le code est ouvert. À la maison, une [édition serveur](#installation-à-la-maison)
  tourne sur votre réseau et prévient Home Assistant quand un vin arrive en fin de garde.

**Ce que Pi-Krat ne fait pas (encore)** : pas de reconnaissance d'étiquette par photo, pas de notes
de dégustation partagées, pas de cotes ni de prix du marché, pas de version iPhone. Si c'est
l'essentiel pour vous, d'autres applis le font très bien.

## Fonctionnalités

- **Stock en un geste** : `−` / `+` sur chaque vin. « Annuler » (10 s) défait toute la série de clics
  sur un même vin, sans rien décaler à l'écran.
- **Ajout et modification** de fiches : nom, type, région, millésime (ou `NM`), cépages, durée de garde.
- **Saisie assistée** : suggestions de régions et de cépages (principaux cépages français + ceux
  déjà dans la feuille), plusieurs cépages par vin.
- **Suppression** d'un vin depuis sa fiche, avec confirmation, même à 0 bouteille.
- **Alertes de garde** : badge « À boire » dès le 30/06 de la dernière année, « Garde dépassée » ensuite,
  et un filtre dédié.
- **Répartition** des bouteilles par type et par millésime (graphique en anneau), et par région sur une
  carte de France des régions viticoles : touchez une ligne ou une région pour la situer (hors France : « Autre »).
- **Accords mets-vins** (hors ligne) : page « Accords » par vin ou par plat, et « Que manger avec ? »
  sur la fiche d'un vin. Chaque vin a un profil (corps, tanins, acidité, sucre, bulles, arômes) tiré
  du cépage, de l'appellation, du nom et de l'âge ; des règles de sommelier le comparent à ~190 plats
  et expliquent chaque accord. Choix « Mon goût » (sec, demi-sec, liquoreux) pour classer les bouteilles.
- **Export / import** : la cave dans un fichier daté (sauvegarde, changement d'appareil) ;
  import en fusion (les bouteilles s'additionnent) ou en remplacement, fichier vérifié en entier avant
  toute écriture.
- **Recherche** et filtres par type.
- **Gemini** : la feuille étant la seule source, ce que Gemini y écrit apparaît dans l'appli au
  rafraîchissement, et inversement.
- **Notifications de fin de garde** : sur le téléphone (appli Android, même fermée), ou un message
  groupé quotidien via Home Assistant (installation à la maison).
- **Partage par QR code** (appli Android, Google Sheets) : un proche scanne le code affiché sur votre
  téléphone et retrouve la même cave, sans aucun réglage.
- Thème clair / sombre, pensé pour le mobile ; polices embarquées, aucune ressource externe.

## Comment ça marche

```
 Appli Android ──────────────────────────────┐   (ou cave enregistrée sur le téléphone)
 Navigateur ──► Pi-Krat (serveur, ce dépôt) ─┼──► Google Sheets « Cave » (la seule source)
 Gemini (appli Android/web) ─────────────────┘
```

- Aucune base de données : Pi-Krat lit la feuille à chaque affichage et la **relit juste avant chaque
  écriture**, pour appliquer un mouvement au stock réel (pas à celui affiché il y a 5 minutes).
- Accès à la feuille via un **compte de service** Google, avec qui la feuille est partagée. L'appli
  Android s'adresse directement à Google, sans passer par un serveur.
- Mêmes règles des deux côtés : Python standard + `google-auth` pour le serveur, les mêmes règles en
  JavaScript pour l'appli. Interface en HTML/CSS/JS sans build, embarquée dans l'APK par Capacitor.

## Application Android

Android 8 minimum, installation hors store.

1. Sur le téléphone, télécharger `pikrat-v1.1.apk` depuis la
   [dernière version](https://github.com/Gauvainb/pi-Krat/releases/latest), l'ouvrir et autoriser
   l'installation (Android le demande pour une appli hors store).
2. Au premier lancement, la cave est **sur ce téléphone** : ajoutez vos vins, ou importez une cave
   exportée depuis Pi-Krat.
3. Pour partager la cave et utiliser Gemini : **Paramètres › Où est ma cave › Google Sheets**.
   Un assistant en quatre étapes guide la création de votre accès Google (gratuit) et de la feuille ;
   il propose ensuite de copier les vins du téléphone dans la feuille.
4. Pour un proche : sur votre téléphone, **Paramètres › Partager la cave avec un proche** affiche un
   QR code ; sur le sien, après installation, « Utiliser plutôt un Google Sheets » › **Scanner le QR
   code d'un proche**.

> ⚠️ Ce QR code contient la clé d'accès à la feuille : il donne accès à toute la cave, en lecture et
> en écriture. Ne le montrez qu'à vos proches.

On peut revenir à tout moment à la cave du téléphone (elle est gardée à part) ou repasser sur la
feuille sans refaire l'assistant. La cave du téléphone se sauvegarde avec **Exporter** (menu Partager
d'Android : Drive, mail…), et ce fichier s'importe aussi dans l'installation à la maison.

Les versions 1.x sont signées avec une clé de test : une future version publiée sur un store ne s'installera pas
par-dessus. Il faudra exporter la cave, désinstaller, puis réimporter.

## Format de la feuille

Onglet **`Cave`**, en-têtes en ligne 1 (ordre libre, colonnes en plus ignorées) :

| Nom | Type | Région | Année | Bouteilles | Cépage | Garde (ans) |
|---|---|---|---|---|---|---|
| Chablis 1er Cru | Blanc | Bourgogne | 2020 | 4 | Chardonnay | 6 |
| Ruinart Blanc de Blancs | Champagne | Champagne | NM | 2 | Chardonnay | |

- **Type** : Blanc, Rouge, Rosé, Champagne, Champagne rosé, Effervescent, Effervescent rosé,
  Moelleux / liquoreux, Orange, Fortifié, Autre.
- **Année** : 1900 à l'année en cours, ou `NM`. **Bouteilles** : 0 à 9999. **Garde** : vide ou 1 à 100.
- **Cépage** : texte libre ; plusieurs cépages séparés par des virgules (`Syrah, Grenache`).
- **Un vin** = Nom + Type + Région + Année (casse, accents et espaces ignorés). Ajouter un vin existant
  augmente son stock.
- À 0 bouteille, une ligne **reste** (vin épuisé). On la supprime depuis sa fiche, après confirmation ;
  la suppression est refusée si la ligne a changé entre-temps (autre téléphone, Gemini).
- Une ligne invalide, une formule ou un doublon est signalé « à vérifier » dans l'appli et n'est
  **jamais modifié** par elle.
- Fichier entièrement vide au premier lancement : Pi-Krat crée l'onglet et les en-têtes.

## Installation à la maison

Prérequis : Docker avec Compose, et un compte Google.

### Le plus simple : l'assistant

```bash
git clone https://github.com/Gauvainb/pi-krat.git && cd pi-krat
docker compose up -d --build
```

puis ouvrir **http://localhost:8080** : sans réglage, Pi-Krat affiche un assistant en quatre étapes
(créer l'accès Google, choisir le fichier de clé, partager une feuille vide, coller son adresse). Il
vérifie l'accès, prépare la feuille et enregistre la clé et l'adresse dans le volume `pikrat-data`
(fichiers lisibles par l'appli seule). Une fois configuré, l'assistant n'est plus accessible.

> ⚠️ Tant que l'installation n'est pas faite, toute personne qui atteint l'appli peut la configurer :
> faites-la depuis la machine elle-même (adresse par défaut), avant d'ouvrir l'accès au réseau.

### Ou à la main

#### 1. Côté Google

1. [Google Cloud Console](https://console.cloud.google.com/) : créer un projet, puis activer
   **Google Sheets API** (APIs & Services > Library).
2. IAM & Admin > **Service Accounts** : créer un compte (aucun rôle nécessaire), puis Keys > Add key >
   **JSON**. Ne jamais publier ni commiter cette clé.
3. Créer la feuille (ou en reprendre une au format ci-dessus) et la **partager en Éditeur** avec
   l'adresse e-mail du compte de service.

#### 2. Sur le serveur

```bash
git clone https://github.com/Gauvainb/pi-krat.git && cd pi-krat
cp .env.example .env                 # renseigner SPREADSHEET_ID (adresse de la feuille, entre /d/ et /edit)
mkdir -m 700 secrets
install -m 600 /chemin/vers/cle.json secrets/service-account.json
touch secrets/ha-webhook-url         # vide = notifications désactivées
sudo chown 10001:10001 secrets/*     # l'appli tourne avec l'uid 10001
docker compose up -d --build
```

L'appli répond alors sur **http://localhost:8080**, depuis cette machine seulement. Pour l'ouvrir
depuis les téléphones (réseau local, Tailscale, VPN), dans `.env` :

```bash
PIKRAT_PORT=8080                                   # toutes les interfaces (ou <ip>:8080)
ALLOWED_HOSTS=localhost,127.0.0.1,192.168.1.20     # le nom ou l'IP tapé dans le navigateur
```

puis `docker compose up -d`. Derrière un reverse proxy sur le même réseau Docker :
`proxy_pass http://pikrat:8080`, avec son nom d'hôte dans `ALLOWED_HOSTS`.

> ⚠️ **Pas d'authentification.** Toute personne qui atteint l'appli peut lire et modifier la cave.
> Gardez-la sur un réseau privé (LAN, Tailscale, VPN), jamais exposée sur Internet.

### Vérifier

```bash
docker compose ps                    # « healthy » après une minute environ
docker compose logs --tail 20 pikrat
```

Écran « inaccessible » : API non activée, feuille non partagée, mauvaise clé ou droits du fichier clé
(le journal donne le code HTTP). « Écriture bloquée » : en-têtes manquants ou en double dans la feuille.

## Utiliser Gemini

Gemini (appli Android ou web) sait modifier un Google Sheets. Pour qu'il le fasse bien, créer un
**Gem** (Gemini > Gems > Nouveau Gem) avec par exemple :

> Tu gères ma cave à vin, fichier Google Sheets « Pi-Krat », onglet « Cave » (une ligne par vin : Nom,
> Type, Région, Année, Bouteilles, Cépage, Garde (ans)). Retrouve le vin par mots-clés ; si plusieurs
> correspondent, demande lequel. « J'ai ouvert / bu » = retire 1 dans Bouteilles ; « j'ai acheté » =
> ajoute ou crée la ligne. Ne supprime jamais de ligne, n'ajoute ni total ni section, ne touche aucune
> autre colonne. Réponds en une ligne : « −1 [vin] [année], reste N ».

Puis : *« J'ai ouvert le Chablis 2020 »*. À deux, partager la feuille et le Gem avec l'autre compte.

Gemini peut se tromper de vin ou de fichier : nommez le fichier explicitement et gardez des noms de
vin distinctifs. Ce qu'il casse apparaît « à vérifier » dans Pi-Krat plutôt que d'être écrasé.

## Notifications de garde (optionnel, Home Assistant)

Fin de garde au 31/12 de (millésime + garde) ; alerte dès le 30/06 de cette année. Un contrôle par jour
à partir de `ALERT_HOUR`, un seul message groupé, une fois par vin et par échéance. Envoi raté :
nouvel essai 15 minutes plus tard. Mémoire des envois : `/data/alerts.json` (volume `pikrat-data`).

Dans Home Assistant, une automatisation déclenchée par webhook :

```yaml
alias: Pi-Krat - vins à boire
mode: queued
triggers:
  - trigger: webhook
    webhook_id: "<identifiant long et aléatoire>"
    allowed_methods: [POST]
    local_only: true
actions:
  - action: notify.mobile_app_<telephone>
    data: {title: "{{ trigger.json.title }}", message: "{{ trigger.json.message }}"}
```

puis une ligne dans `secrets/ha-webhook-url` : `http://<ip-de-ha>:8123/api/webhook/<identifiant>`,
et `docker compose restart pikrat`. L'adresse du webhook est traitée comme un secret.

## Configuration

| Variable | Rôle | Défaut |
|---|---|---|
| `SPREADSHEET_ID` | identifiant de la feuille (via `.env`) ; vide : réglages de l'assistant | |
| `GOOGLE_KEY_FILE` | clé JSON du compte de service ; absente : réglages de l'assistant | |
| `DATA_DIR` | où l'assistant enregistre clé et adresse (`config.json`) | `/data` |
| `SHEET_NAME` | nom affiché dans l'appli | `Pi-Krat` |
| `PIKRAT_PORT` | adresse publiée par Docker (`.env`) | `127.0.0.1:8080` |
| `ALLOWED_HOSTS` | noms d'hôte acceptés (protection DNS rebinding, `.env`) | `localhost,127.0.0.1` |
| `HA_WEBHOOK_URL_FILE` | fichier contenant l'adresse du webhook ; vide : pas de notification | |
| `STATE_FILE` | mémoire des alertes | `/data/alerts.json` |
| `ALERT_HOUR`, `TZ` | heure du contrôle, fuseau | `9`, `Europe/Paris` |
| `BIND`, `PORT` | écoute | `0.0.0.0`, `8080` |

## Développement

Aucune dépendance pour l'aperçu et les tests : une feuille simulée en mémoire remplace Google.

```bash
python3 -m pikrat.preview                     # http://127.0.0.1:8765/, données fictives
python3 -m pikrat.preview --scenario probleme # lignes à vérifier (invalide + doublon)
python3 -m pikrat.preview --scenario vide     # fichier vierge
python3 -m pikrat.preview --scenario entete   # en-tête manquant, écriture bloquée
python3 -m pikrat.preview --scenario panne    # feuille inaccessible
python3 -m pikrat.preview --scenario installation  # assistant (toute clé au bon format, feuille simulée)
python3 -m pikrat.preview --alerte            # affiche le message d'alerte, n'envoie rien

python3 -m unittest discover -s tests -t .    # un test est ignoré sans google-auth
node --test tests/js/                         # interface (règles et stockage en JavaScript)
outils/apercu.sh <branche>                    # aperçu d'une branche : serveur fictif :8091, sur l'appareil :8092
```

Appli Android (dossier `app/`, Capacitor) : `app/build-web.sh` copie l'interface dans `app/www`,
réglée sur l'édition « téléphone ». Chaque push construit une APK de test sur GitHub Actions
(artefact `pikrat-apk`), sans SDK Android à installer.

```bash
outils/apk.sh <branche>                       # télécharge l'APK d'une branche, proposée sur :8093
outils/emulateur.sh --test                    # parcours complet dans un émulateur Android (Playwright)
```

Organisation : `cellar.py` (règles métier pures), `service.py` (opérations, verrou, relecture avant
écriture), `sheets.py` (API Sheets + feuille simulée), `server.py` (API JSON + fichiers statiques),
`alerts.py` (contrôle de garde), `setup.py` (assistant d'installation), `static/` (interface commune :
`app.js`, règles en JavaScript `cellar.js` / `service.js`, sources `store-*.js`, accès Google `google.js`,
partage `share.js`).

## Limites connues

- Une modification faite dans la feuille (Gemini, à la main) **pendant** la fraction de seconde entre
  la relecture et l'écriture de l'appli peut être écrasée. Les téléphones entre eux sont protégés.
- Quota de l'API Sheets : 60 lectures par minute pour le compte de service (un mouvement en coûte deux).
- « Annuler » ne porte que sur la dernière série de clics de l'appareil, pendant 10 secondes.
- Appli Android avec Google Sheets : il faut du réseau pour lire et modifier la cave.

## Confidentialité

*Dernière mise à jour : 29 novembre 2026.*

Pi-Krat n'a pas de serveur central : ni l'auteur ni personne d'autre ne reçoit votre cave, votre
nom ou votre adresse e-mail. Pas de compte, pas de publicité, pas de statistiques d'usage, pas de
traceur. Voici, pour chaque cas, ce qui est enregistré, où, et ce qui sort de l'appareil.

### Appli Android, cave « Sur ce téléphone »

| Donnée | Où elle est | Ce qui en est fait |
|---|---|---|
| Vos vins (nom, type, région, millésime, cépages, garde, nombre de bouteilles) | Fichier privé de l'appli, sur le téléphone | Rien ne sort du téléphone, sauf par la sauvegarde Android (ci-dessous) ou si vous l'exportez. |
| Réglages (thème, notifications, écran en cours, tuto vu) | Stockage privé de l'appli | Restent sur le téléphone. |

### Appli Android, cave « Google Sheets »

| Donnée | Où elle est | Ce qui en est fait |
|---|---|---|
| Vos vins | Dans **votre** Google Sheets | L'appli les lit et les écrit directement chez Google (`sheets.googleapis.com`), sans intermédiaire. |
| Clé du compte de service et adresse de la feuille | Fichier privé de l'appli | Servent à obtenir un jeton d'accès auprès de Google (`oauth2.googleapis.com`). La clé ne quitte le téléphone que par le QR code de partage, si vous le montrez. Elle est exclue de la sauvegarde Android. |

Les données sont alors traitées par Google selon les conditions de votre compte Google et de votre
projet Google Cloud ([règles de confidentialité de Google](https://policies.google.com/privacy)).

### Appli Android : ce qui vaut dans les deux cas

- **Caméra** : utilisée seulement pour scanner le QR code de partage. L'image est analysée sur le
  téléphone et n'est ni enregistrée ni envoyée. Le scanner s'appuie sur la bibliothèque ML Kit de
  Google, qui envoie à Google des **informations techniques** (modèle et version d'Android du
  téléphone, version de l'appli, temps de traitement, codes d'erreur) pour ses diagnostics, jamais
  l'image ni le contenu du QR code. Détail : [divulgation des données de ML Kit](https://developers.google.com/ml-kit/android-data-disclosure)
  et [scanner de codes-barres ML Kit sur Android](https://developers.google.com/ml-kit/vision/barcode-scanning/android).
- **Notifications** : calculées et affichées par le téléphone lui-même (aucun service de
  notification en ligne).
- **Sauvegarde Android** : si elle est activée sur votre téléphone, Android peut inclure la cave
  « Sur ce téléphone » et les réglages dans votre sauvegarde Google (chiffrée). La clé Google Sheets
  en est exclue.
- **Export** : le fichier part uniquement là où vous choisissez de l'envoyer (menu Partager d'Android).
- **Polices et images** sont incluses dans l'appli : aucune requête vers un service tiers à l'affichage.

### Installation à la maison (serveur)

| Donnée | Où elle est | Ce qui en est fait |
|---|---|---|
| Vos vins | Dans votre Google Sheets | Lus et écrits par votre serveur via l'API Google Sheets. |
| Clé du compte de service, adresse de la feuille | Sur votre serveur (`secrets/` ou volume `/data`), lisibles par le seul compte de l'appli | Servent à joindre Google. |
| Journaux | Sortie du conteneur Docker, sur votre serveur | Adresse IP de l'appareil, page demandée et code de réponse, comme tout serveur web. Rien n'est envoyé ailleurs. |
| Alertes de garde (optionnel) | Votre Home Assistant | Une fois par jour au plus, pour les vins à boire : nom, millésime, type, nombre de bouteilles et fin de garde, envoyés au webhook que vous avez configuré. L'état des alertes déjà envoyées reste dans `/data/alerts.json`. |

### Gemini

Si vous faites modifier la cave par Gemini, c'est entre vous et Google : Pi-Krat n'intervient pas
et ne reçoit rien. Ce sont les [règles de confidentialité des applis Gemini](https://support.google.com/gemini/answer/13594961?hl=fr) qui s'appliquent.

### Fiche « Sécurité des données » (Google Play)

Déclaration prévue pour la fiche Play Store de l'appli Android, tirée des sections ci-dessus :

| Question du formulaire | Réponse |
|---|---|
| Données collectées | **Infos et performances de l'appli › Diagnostics**, par la bibliothèque ML Kit du scanner de QR (modèle et version d'Android du téléphone, version de l'appli, temps de traitement, codes d'erreur). Finalité : analyses et diagnostics de Google pour ML Kit. **Vos vins** : envoyés seulement à votre propre Google Sheets si vous choisissez cette source, à déclarer par prudence en *Activité dans les applis › Autre contenu généré par l'utilisateur*, finalité « Fonctionnement de l'appli ». |
| Données partagées avec des tiers | Aucune. |
| Chiffrement en transit | Oui (HTTPS pour Google Sheets et ML Kit). |
| Suppression des données | Oui, par l'utilisateur : désinstaller l'appli, supprimer sa feuille Google (voir ci-dessous). |
| Collecte facultative | ML Kit : seulement quand on scanne un QR code. Google Sheets : seulement si on choisit cette source. |
| Données de localisation, contacts, identifiants, photos | Aucune. |

### Vos droits

Tout est chez vous : pour supprimer vos données, désinstallez l'appli (cave « Sur ce téléphone »),
supprimez la feuille Google, et supprimez la clé du compte de service dans la console Google Cloud.
Pi-Krat ne détient aucune donnée qu'il pourrait vous communiquer, corriger ou effacer à votre place.
Question ou signalement : ouvrez une [issue sur GitHub](https://github.com/Gauvainb/pi-Krat/issues).

## Licence

Carte des régions : contours des départements Admin Express (IGN), via
[france-geojson](https://github.com/gregoiredavid/france-geojson), [Licence ouverte Etalab](https://www.etalab.gouv.fr/licence-ouverte-open-licence) ;
regénérée par `outils/carte-regions.py`. QR codes : [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).


[PolyForm Noncommercial 1.0.0](LICENSE) : vous pouvez lire, installer, modifier et utiliser Pi-Krat
pour un usage personnel ou non commercial. Tout usage commercial (revente, service payant,
intégration dans un produit vendu) est réservé à l'auteur ; contactez-le via GitHub pour en discuter.
