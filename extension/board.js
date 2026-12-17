// Lecture de l'échiquier Chess.com et construction de la FEN.
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});
  const S = NC.SELECTORS;

  function queryFirst(root, selectors) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function matchClass(el, re) {
    for (const c of el.classList) {
      const m = re.exec(c);
      if (m) return m;
    }
    return null;
  }

  // { file: 1..8, rank: 1..8 } ou null
  function parseSquare(el) {
    const m = matchClass(el, S.squareClassRe);
    return m ? { file: +m[1], rank: +m[2] } : null;
  }

  // { color: 'w'|'b', type: 'p'|'n'|... } ou null
  function parsePiece(el) {
    const m = matchClass(el, S.pieceClassRe);
    return m ? { color: m[1], type: m[2] } : null;
  }

  function findBoard() {
    return queryFirst(document, S.board);
  }

  function isFlipped(board) {
    return board.classList.contains(S.flippedClass);
  }

  // grid[rank][file] = { color, type } | null  (indices 1..8)
  function readGrid(board) {
    const grid = Array.from({ length: 9 }, () => Array(9).fill(null));
    let count = 0;
    for (const el of board.querySelectorAll(S.piece)) {
      const p = parsePiece(el);
      const sq = parseSquare(el);
      if (!p || !sq) continue;
      grid[sq.rank][sq.file] = p;
      count++;
    }
    return { grid, count };
  }

  function sqName(sq) {
    return 'abcdefgh'[sq.file - 1] + sq.rank;
  }

  // Dernier coup déduit des cases surlignées : { from, to, piece } ou null.
  function lastMoveFromHighlights(board, grid) {
    const squares = [];
    for (const el of board.querySelectorAll(S.highlight)) {
      const sq = parseSquare(el);
      if (sq && !squares.some((s) => s.file === sq.file && s.rank === sq.rank)) squares.push(sq);
    }
    if (squares.length !== 2) return null;
    const [a, b] = squares;
    const pa = grid[a.rank][a.file];
    const pb = grid[b.rank][b.file];
    if (pa && !pb) return { from: b, to: a, piece: pa };
    if (pb && !pa) return { from: a, to: b, piece: pb };
    return null;
  }

  // Nombre de demi-coups joués jusqu'à la position affichée, ou null.
  function plyCountFromMoveList() {
    const list = queryFirst(document, S.moveList);
    if (!list) return null;
    let plies = [];
    for (const sel of S.moveListPly) {
      plies = Array.from(list.querySelectorAll(sel));
      if (plies.length) break;
    }
    if (!plies.length) return 0;
    const cls = S.selectedPlyClass;
    const idx = plies.findIndex(
      (p) => p.classList.contains(cls) || p.querySelector('.' + cls)
    );
    return idx >= 0 ? idx + 1 : plies.length;
  }

  function sideToMove(lastMove) {
    const plies = plyCountFromMoveList();
    const fromList = plies === null ? null : plies % 2 === 0 ? 'w' : 'b';
    const fromHl = lastMove ? (lastMove.piece.color === 'w' ? 'b' : 'w') : null;

    if (fromList && fromHl && fromList !== fromHl) {
      // Désaccord : la surbrillance reflète la position réellement affichée.
      return { side: fromHl, source: 'surbrillance (liste des coups en désaccord)' };
    }
    if (fromList) return { side: fromList, source: `liste des coups (${plies} demi-coups)` };
    if (fromHl) return { side: fromHl, source: 'surbrillance du dernier coup' };
    return { side: 'w', source: 'défaut' };
  }

  function castling(grid) {
    const is = (r, f, color, type) => {
      const p = grid[r][f];
      return p && p.color === color && p.type === type;
    };
    let s = '';
    if (is(1, 5, 'w', 'k')) {
      if (is(1, 8, 'w', 'r')) s += 'K';
      if (is(1, 1, 'w', 'r')) s += 'Q';
    }
    if (is(8, 5, 'b', 'k')) {
      if (is(8, 8, 'b', 'r')) s += 'k';
      if (is(8, 1, 'b', 'r')) s += 'q';
    }
    return s || '-';
  }

  function enPassant(lastMove) {
    if (!lastMove || lastMove.piece.type !== 'p') return '-';
    const { from, to, piece } = lastMove;
    if (from.file !== to.file || Math.abs(from.rank - to.rank) !== 2) return '-';
    return sqName({ file: from.file, rank: piece.color === 'w' ? 3 : 6 });
  }

  function placement(grid) {
    const rows = [];
    for (let r = 8; r >= 1; r--) {
      let row = '';
      let empty = 0;
      for (let f = 1; f <= 8; f++) {
        const p = grid[r][f];
        if (!p) {
          empty++;
          continue;
        }
        if (empty) row += empty;
        empty = 0;
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return rows.join('/');
  }

  function countKings(grid) {
    let w = 0, b = 0;
    for (let r = 1; r <= 8; r++)
      for (let f = 1; f <= 8; f++) {
        const p = grid[r][f];
        if (p && p.type === 'k') p.color === 'w' ? w++ : b++;
      }
    return { w, b };
  }

  // Lit la position affichée. `sideOverride` = 'w'|'b' pour forcer le trait.
  // Retourne { fen, side, sideSource, flipped, board } ou null si illisible.
  function readPosition(sideOverride) {
    const board = findBoard();
    if (!board) return null;
    const { grid, count } = readGrid(board);
    if (!count) return null;
    const kings = countKings(grid);
    if (kings.w !== 1 || kings.b !== 1) return null; // animation en cours ou DOM inattendu

    const lastMove = lastMoveFromHighlights(board, grid);
    let { side, source } = sideToMove(lastMove);
    if (sideOverride === 'w' || sideOverride === 'b') {
      side = sideOverride;
      source = 'manuel';
    }
    const fen = [placement(grid), side, castling(grid), enPassant(lastMove), '0', '1'].join(' ');
    return { fen, side, sideSource: source, flipped: isFlipped(board), board };
  }

  NC.findBoard = findBoard;
  NC.readPosition = readPosition;
})();
