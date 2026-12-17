# Brief : extension Chrome « meilleur coup » pour Chess.com

## Objectif

Une extension Chrome (Manifest V3) qui lit la position affichée sur Chess.com, l'analyse avec Stockfish en local dans le navigateur et affiche le meilleur coup (flèche sur l'échiquier + petit panneau avec l'évaluation).

## Architecture proposée

```
manifest.json
content.js        -> lit l'échiquier, construit la FEN, dessine la flèche et le panneau
engine.html/.js   -> page de l'extension chargée en iframe invisible, fait tourner Stockfish dans un Worker
stockfish/        -> fichiers du moteur
popup.html/.js    -> réglages (profondeur, activer/désactiver)
```

### Pourquoi une iframe

Un content script ne peut pas lancer un Worker depuis l'URL de l'extension (origine différente de chess.com). Solution : injecter une iframe vers `chrome-extension://<id>/engine.html` (déclarée dans `web\_accessible\_resources`), qui crée le Worker Stockfish. Échange content script ↔ iframe par `postMessage`.

### Stockfish

* Paquet npm `stockfish` (version 19.0.2 au moment de ce brief).
* Utiliser `bin/stockfish-19-lite-single.js` + `bin/stockfish-19-lite-single.wasm` : version légère et **mono-thread**, donc pas besoin de SharedArrayBuffer ni des en-têtes COOP/COEP.
* Le WASM dans une page d'extension MV3 exige dans le manifest :

```json
  "content\_security\_policy": {
    "extension\_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"
  }
  ```

* Protocole UCI : `uci` → `isready` → `ucinewgame` → `position fen <FEN>` → `go depth 15` (ou `go movetime 1000`) → lire `info ... score cp|mate ... pv ...` et `bestmove e2e4`.
* Envoyer `stop` avant chaque nouvelle position pour ne pas empiler les analyses.

## Lecture de l'échiquier sur Chess.com

À **vérifier dans le DOM réel** (Chess.com change parfois ses classes) :

* Conteneur : élément `wc-chess-board` (classe `board`). Il porte la classe `flipped` quand on joue avec les noirs.
* Pièces : `div.piece` avec deux classes utiles, par exemple `wp square-52`

  * `wp` / `bk` … = couleur (`w`/`b`) + type (`p n b r q k`)
  * `square-XY` = X colonne 1–8 (a–h), Y rangée 1–8 → `square-52` = e2
* Surveiller les changements avec un `MutationObserver` sur l'échiquier (avec un petit délai pour attendre la fin des animations).

### Construire la FEN

1. Placement des pièces : à partir des classes ci-dessus.
2. Trait (qui joue) : le plus difficile. Pistes, par ordre de fiabilité :

   * compter les demi-coups dans la liste des coups (`wc-simple-move-list` / éléments `.node` ou `.main-line-ply`, à vérifier) ;
   * sinon repérer les cases surlignées du dernier coup (`div.highlight`) et la couleur de la pièce arrivée ;
   * toujours prévoir un bouton manuel « Trait aux blancs / noirs » dans le panneau.
3. Roques : déduits (roi et tours encore sur leurs cases de départ). Approximation acceptable.
4. Prise en passant : `-` par défaut, ou déduite du dernier coup si un pion vient d'avancer de deux cases.
5. Compteurs : `0 1` suffit pour Stockfish.

## Affichage

* Flèche en SVG superposée à l'échiquier, en tenant compte de `flipped`.
* Petit panneau déplaçable : meilleur coup (ex. `Cf3`), évaluation (`+0.8` ou `Mat en 3`), profondeur, ligne principale.
* Raccourci clavier pour masquer/afficher.

## Étapes de travail suggérées

1. Manifest + content script qui affiche la FEN dans la console sur `/play/computer`.
2. Iframe moteur + Stockfish qui renvoie `bestmove` pour une FEN fixe.
3. Relier les deux, puis la flèche et le panneau.
4. Garde-fou sur les URL, popup de réglages.
5. Test : charger l'extension non empaquetée (`chrome://extensions` → Mode développeur → Charger l'extension non empaquetée), jouer contre un bot, comparer avec l'analyse de Chess.com.

## Points d'attention

* Les sélecteurs CSS sont le point fragile : les isoler dans un seul fichier pour les corriger facilement.
* Ne rien envoyer à un serveur : tout se fait en local.

