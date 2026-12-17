// Tous les sélecteurs dépendant du DOM de Chess.com sont ici.
// Si Chess.com change ses classes, c'est le seul fichier à corriger.
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});

  NC.SELECTORS = {
    // Conteneur de l'échiquier (essayés dans l'ordre).
    board: ['wc-chess-board', 'chess-board', '.board'],
    // Classe posée sur l'échiquier quand on joue avec les noirs.
    flippedClass: 'flipped',
    // Pièces : <div class="piece wp square-52">.
    piece: '.piece',
    pieceClassRe: /^([wb])([pnbrqk])$/,
    squareClassRe: /^square-([1-8])([1-8])$/,
    // Cases surlignées du dernier coup.
    highlight: '.highlight',
    // Liste des coups et demi-coups.
    moveList: ['wc-simple-move-list', '.move-list', 'vertical-move-list'],
    moveListPly: ['.main-line-ply', '.node[data-node]', '.node'],
    // Classe du demi-coup actuellement affiché (navigation dans l'historique).
    selectedPlyClass: 'selected',
  };
})();
