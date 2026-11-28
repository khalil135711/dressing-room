# Cabine d'essayage virtuelle (Desktop App)
<img width="1376" height="768" alt="g1" src="https://github.com/user-attachments/assets/1dbaccd0-bb15-428d-bfd2-fc1395e7e99d" />

Application desktop (Electron) pour **tester des vêtements en ligne sur un avatar avant de les acheter**.
Inspirée d'une « dressing room » virtuelle : avatar, panier d'essai, looks enregistrés et assistant de style qui utilise la météo.

Deux modes d'essayage (sélecteur sous la scène) :

| Mode | Rendu | Prérequis |
|------|-------|-----------|
| **Aperçu 2D** | Le vêtement découpé est superposé à l'avatar (couleurs, style, combinaisons) | Aucun, 100 % local et gratuit |
| **Essayage IA** | **Rendu réaliste** : le vêtement est « porté » sur ta photo (plis, ombres, coupe) | Ta photo + une clé API [FASHN](https://fashn.ai) (payant, par crédits) |

## Fonctions

- **Avatar** : mannequin intégré ou **ta propre photo** (de face, bras le long du corps).
- **Panier d'essai** : ajoute un vêtement via un **lien de produit** (image, titre et prix récupérés automatiquement) ou via une **image locale**.
- **Découpe du fond** automatique (fond uni des photos produit), avec réglage de tolérance et aperçu.
- **Essayage** : glisser-déposer, molette = taille, rotation, miroir, devant/derrière. Un haut remplace le haut précédent, une robe remplace haut + bas.
- **Style Assistant** : météo réelle (Open-Meteo, sans clé API) + événement (Sport / Travail / Sortie / Décontracté) → propose 3 tenues avec ce qu'il y a dans le panier, et te dit ce qu'il manque (ex. une veste s'il fait 8 °C).
- **Total du look** en €, **looks enregistrés**, **export PNG**.
- Données **100 % locales** (fichier `data.json` dans le dossier utilisateur de l'app).

## Installation

Prérequis : [Node.js](https://nodejs.org) 18+.

```bash
npm install
npm start
```

Créer un installateur (Windows / macOS / Linux) :

```bash
npm run dist
```

## Avatar par défaut

L'app démarre avec une photo intégrée (`renderer/default-avatar.js`). Remplace-la avec **Ma photo** ; **Mannequin** revient au mannequin. Pour de meilleurs résultats : photo de face, plein pied, bras le long du corps, sans téléphone devant le torse, bonne lumière.

## Essayage IA (réaliste)

1. Clique sur **⚙ Réglages IA**, colle ta clé API FASHN, **Tester**, **Enregistrer**. La clé est stockée localement (chiffrée par le système quand c'est possible) et n'est jamais exposée à l'interface.
2. Charge **ta photo** (bouton « Ma photo ») : de face, bras le long du corps, bonne lumière, fond simple.
3. Passe le sélecteur sur **Essayage IA** puis clique sur un vêtement du panier. Le résultat remplace la photo ; chaque vêtement suivant est essayé **par-dessus le résultat précédent** (haut, puis bas, puis veste).
4. **↶ Annuler IA** revient en arrière. Les chaussures et accessoires ne sont pas gérés par l'IA : ils restent en aperçu 2D.
5. Le bouton « Essayer » du Style Assistant enchaîne automatiquement les essayages de la tenue.

**À savoir**
- Chaque essayage consomme des crédits chez FASHN. Vérifie les tarifs sur leur site.
- **Confidentialité** : en mode IA, ta photo et l'image du vêtement sont envoyées au service FASHN. Le mode 2D reste entièrement local.
- Le service est appelé via `POST /v1/run` puis `GET /v1/status/{id}` (modèle `tryon-v1.6`). Si l'API change, regarde `tryon:run` dans `main.js` et la doc officielle : https://docs.fashn.ai
- Même en IA, le rendu reste une **estimation visuelle** : il ne garantit ni la taille ni la coupe réelle.

## Utilisation rapide

1. **+ Ajouter** → colle le lien d'un produit → **Importer** → vérifie la découpe → **Ajouter au panier**.
2. Clique sur un vêtement du panier pour l'essayer, ajuste-le sur l'avatar.
3. Dans **Style Assistant** : entre ta ville → **Météo** → choisis l'événement → **Proposer des tenues**.
4. **Enregistrer** le look ou **Exporter PNG**.

## Limites connues

- Certains shops bloquent les requêtes automatiques ou chargent leurs images en JavaScript : dans ce cas, enregistre l'image du produit et utilise **« Ou choisir une image… »**.
- La découpe du fond fonctionne bien sur **fond uni** (blanc/gris). Pour les photos portées sur mannequin ou fonds complexes, elle sera imparfaite : préfère les photos « packshot ».
- Le mode 2D ne simule pas la coupe/taille ; le mode IA donne un rendu réaliste mais indicatif.
- Respecte les conditions d'utilisation des shops : les images importées sont destinées à un **usage personnel** (tester avant d'acheter), pas à la republication.

## Structure

```
main.js            Processus principal Electron : stockage, import produit (og:image), météo
preload.js         Pont sécurisé (contextBridge) entre l'UI et le processus principal
renderer/
  index.html       Interface
  style.css        Style
  app.js           Scène d'essayage, découpe du fond, assistant, looks
```

Sécurité : `contextIsolation` activé, `nodeIntegration` désactivé, sandbox, CSP stricte.

## Roadmap

- Essayage IA **local** (IDM-VTON / OOTDiffusion avec GPU) comme alternative à l'API : il suffit de remplacer le handler `tryon:run` dans `main.js`.
- Détourage de la personne et décor « cabine » autour de la photo.
- Warp automatique selon la pose (MediaPipe Pose) pour placer les vêtements sans réglage manuel.
- Suggestion de taille à partir des mensurations.
- Alerte de baisse de prix / comparaison entre shops.

## Licence

MIT

---

## Résumé en darija

Hadi app Desktop (Electron) bach t-testi l-7wayj dyal l-shops online 9bl ma tchrihom: kat-3tiha lien dyal produit, kat-jib tswira o taman, kat7iyd l-background, o kat-7ot l-7aja 3la avatar dyalek (mannequin wla tswira dyalek). L-Style Assistant kaychouf l-meteo o l-event (sport/travail/sortie) o kay9tar7 tenues. Kolchi local 3la PC.
Tachghil: `npm install` ثم `npm start`.
Fih jouj modes: **Aperçu 2D** (local o free) o **Essayage IA** (realistic b7al video): khassk clé API dyal FASHN (payant) o tswira dyalek. F mode IA tswira dyalek o l-vêtement kaytsifto l-service FASHN.
