// Mini-moteur de règles : coups légaux, notation SAN (lettres françaises),
// vérification / correction d'une FEN lue sur l'échiquier.
// Cases : index 0..63, index = rangée * 8 + colonne (a1 = 0, h8 = 63).
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});

  const FILES = 'abcdefgh';
  const LETTERS_FR = { n: 'C', b: 'F', r: 'T', q: 'D', k: 'R' };
  const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  const sqName = (s) => FILES[s & 7] + ((s >> 3) + 1);
  const sqIndex = (n) => (n.charCodeAt(1) - 49) * 8 + (n.charCodeAt(0) - 97);
  const colorOf = (p) => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
  const other = (c) => (c === 'w' ? 'b' : 'w');
  const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;

  function parseFen(fen) {
    const [placement, turn = 'w', castling = '-', ep = '-'] = fen.trim().split(/\s+/);
    const rows = placement.split('/');
    if (rows.length !== 8) throw new Error('FEN : 8 rangées attendues');
    const board = Array(64).fill(null);
    rows.forEach((row, i) => {
      const r = 7 - i;
      let f = 0;
      for (const ch of row) {
        if (/[1-8]/.test(ch)) f += +ch;
        else if (/[pnbrqkPNBRQK]/.test(ch) && f < 8) board[r * 8 + f++] = ch;
        else throw new Error('FEN : caractère invalide');
      }
      if (f !== 8) throw new Error('FEN : rangée incomplète');
    });
    return {
      board,
      turn: turn === 'b' ? 'b' : 'w',
      castling: castling === '-' ? '' : castling,
      ep: /^[a-h][36]$/.test(ep) ? sqIndex(ep) : null,
    };
  }

  function toFen(pos) {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = '', empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = pos.board[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) row += empty;
        empty = 0;
        row += p;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    const ep = pos.ep === null ? '-' : sqName(pos.ep);
    return `${rows.join('/')} ${pos.turn} ${pos.castling || '-'} ${ep} 0 1`;
  }

  // La case `sq` est-elle attaquée par le camp `by` ?
  function attacked(board, sq, by) {
    const f = sq & 7, r = sq >> 3;
    const up = (p) => (by === 'w' ? p.toUpperCase() : p);
    const pr = r + (by === 'w' ? -1 : 1);
    for (const df of [-1, 1]) {
      if (onBoard(f + df, pr) && board[pr * 8 + f + df] === up('p')) return true;
    }
    for (const [df, dr] of KNIGHT) {
      if (onBoard(f + df, r + dr) && board[(r + dr) * 8 + f + df] === up('n')) return true;
    }
    for (const [df, dr] of KING) {
      if (onBoard(f + df, r + dr) && board[(r + dr) * 8 + f + df] === up('k')) return true;
    }
    const slide = (dirs, kinds) => {
      for (const [df, dr] of dirs) {
        let ff = f + df, rr = r + dr;
        while (onBoard(ff, rr)) {
          const p = board[rr * 8 + ff];
          if (p) {
            if (colorOf(p) === by && kinds.includes(p.toLowerCase())) return true;
            break;
          }
          ff += df;
          rr += dr;
        }
      }
      return false;
    };
    return slide(DIAG, 'bq') || slide(ORTH, 'rq');
  }

  function inCheck(pos, color = pos.turn) {
    const k = pos.board.indexOf(color === 'w' ? 'K' : 'k');
    return k >= 0 && attacked(pos.board, k, other(color));
  }

  function pseudoMoves(pos) {
    const { board, turn } = pos;
    const opp = other(turn);
    const moves = [];
    for (let s = 0; s < 64; s++) {
      const p = board[s];
      if (!p || colorOf(p) !== turn) continue;
      const t = p.toLowerCase();
      const f = s & 7, r = s >> 3;
      const add = (to, extra) =>
        moves.push({ from: s, to, piece: t, captured: board[to] ? board[to].toLowerCase() : null, ...extra });

      if (t === 'p') {
        const dir = turn === 'w' ? 1 : -1;
        const last = turn === 'w' ? 7 : 0;
        const addPawn = (to, extra) => {
          if (to >> 3 === last) for (const pr of 'qrbn') add(to, { ...extra, promotion: pr });
          else add(to, extra);
        };
        const r1 = r + dir;
        if (!onBoard(f, r1)) continue;
        if (!board[r1 * 8 + f]) {
          addPawn(r1 * 8 + f);
          const r2 = r + 2 * dir;
          if (r === (turn === 'w' ? 1 : 6) && !board[r2 * 8 + f]) add(r2 * 8 + f, { double: true });
        }
        for (const df of [-1, 1]) {
          if (!onBoard(f + df, r1)) continue;
          const to = r1 * 8 + f + df;
          if (board[to] && colorOf(board[to]) === opp) addPawn(to);
          else if (pos.ep === to) add(to, { enPassant: true, captured: 'p' });
        }
      } else if (t === 'n' || t === 'k') {
        for (const [df, dr] of t === 'n' ? KNIGHT : KING) {
          if (!onBoard(f + df, r + dr)) continue;
          const to = (r + dr) * 8 + f + df;
          if (!board[to] || colorOf(board[to]) === opp) add(to);
        }
        const home = turn === 'w' ? 0 : 56;
        if (t === 'k' && s === home + 4 && !attacked(board, s, opp)) {
          const rook = turn === 'w' ? 'R' : 'r';
          const [K, Q] = turn === 'w' ? ['K', 'Q'] : ['k', 'q'];
          if (pos.castling.includes(K) && board[home + 7] === rook && !board[home + 5] && !board[home + 6] &&
              !attacked(board, home + 5, opp) && !attacked(board, home + 6, opp)) {
            add(home + 6, { castle: 'k' });
          }
          if (pos.castling.includes(Q) && board[home] === rook && !board[home + 1] && !board[home + 2] &&
              !board[home + 3] && !attacked(board, home + 3, opp) && !attacked(board, home + 2, opp)) {
            add(home + 2, { castle: 'q' });
          }
        }
      } else {
        const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : DIAG.concat(ORTH);
        for (const [df, dr] of dirs) {
          let ff = f + df, rr = r + dr;
          while (onBoard(ff, rr)) {
            const to = rr * 8 + ff;
            if (board[to]) {
              if (colorOf(board[to]) === opp) add(to);
              break;
            }
            add(to);
            ff += df;
            rr += dr;
          }
        }
      }
    }
    return moves;
  }

  function makeMove(pos, m) {
    const b = pos.board.slice();
    const p = b[m.from];
    b[m.from] = null;
    b[m.to] = m.promotion ? (pos.turn === 'w' ? m.promotion.toUpperCase() : m.promotion) : p;
    if (m.enPassant) b[m.to + (pos.turn === 'w' ? -8 : 8)] = null;
    if (m.castle) {
      const home = m.from & ~7;
      if (m.castle === 'k') { b[home + 5] = b[home + 7]; b[home + 7] = null; }
      else { b[home + 3] = b[home]; b[home] = null; }
    }
    let c = pos.castling;
    const strip = (chars) => { for (const ch of chars) c = c.replace(ch, ''); };
    if (p === 'K') strip('KQ');
    if (p === 'k') strip('kq');
    for (const s of [m.from, m.to]) {
      if (s === 0) strip('Q');
      if (s === 7) strip('K');
      if (s === 56) strip('q');
      if (s === 63) strip('k');
    }
    return { board: b, turn: other(pos.turn), castling: c, ep: m.double ? (m.from + m.to) / 2 : null };
  }

  function legalMoves(pos) {
    return pseudoMoves(pos).filter((m) => !inCheck(makeMove(pos, m), pos.turn));
  }

  function san(pos, m, letters = LETTERS_FR) {
    let s;
    if (m.castle) s = m.castle === 'k' ? 'O-O' : 'O-O-O';
    else if (m.piece === 'p') {
      s = (m.captured ? FILES[m.from & 7] + 'x' : '') + sqName(m.to);
      if (m.promotion) s += '=' + letters[m.promotion];
    } else {
      s = letters[m.piece];
      const rivals = legalMoves(pos).filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      if (rivals.length) {
        const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = rivals.some((o) => o.from >> 3 === m.from >> 3);
        if (!sameFile) s += FILES[m.from & 7];
        else if (!sameRank) s += (m.from >> 3) + 1;
        else s += sqName(m.from);
      }
      if (m.captured) s += 'x';
      s += sqName(m.to);
    }
    const next = makeMove(pos, m);
    if (inCheck(next)) s += legalMoves(next).length ? '+' : '#';
    return s;
  }

  function findUci(pos, uci) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci || '')) return null;
    const from = sqIndex(uci.slice(0, 2)), to = sqIndex(uci.slice(2, 4)), promo = uci[4] || undefined;
    return legalMoves(pos).find((m) => m.from === from && m.to === to && m.promotion === promo) || null;
  }

  // Convertit une ligne UCI en SAN ; s'arrête au premier coup illégal.
  function pvToSan(fen, uciMoves, max = 10) {
    const out = [];
    let pos = parseFen(fen);
    for (const uci of uciMoves.slice(0, max)) {
      const m = findUci(pos, uci);
      if (!m) break;
      out.push(san(pos, m));
      pos = makeMove(pos, m);
    }
    return out;
  }

  // Vérifie une FEN lue sur l'échiquier et corrige ce qui peut l'être.
  // { ok, reason } ou { ok, fen, corrected, legalCount, inCheck }
  function sanitize(fen) {
    let pos;
    try {
      pos = parseFen(fen);
    } catch (e) {
      return { ok: false, reason: e.message };
    }
    const count = (p) => pos.board.filter((x) => x === p).length;
    if (count('K') !== 1 || count('k') !== 1) return { ok: false, reason: 'il faut exactement un roi de chaque couleur' };
    for (let f = 0; f < 8; f++) {
      if (/[pP]/.test(pos.board[f] || '') || /[pP]/.test(pos.board[56 + f] || '')) {
        return { ok: false, reason: 'pion sur la première ou la dernière rangée' };
      }
    }
    let corrected = false;
    if (inCheck(pos, other(pos.turn))) {
      // Le camp qui vient de jouer ne peut pas être en échec : le trait est forcément à l'autre.
      if (inCheck(pos, pos.turn)) return { ok: false, reason: 'les deux rois sont en échec' };
      pos.turn = other(pos.turn);
      pos.ep = null;
      corrected = true;
    }
    if (pos.ep !== null) {
      const epRank = pos.turn === 'w' ? 5 : 2;
      if (pos.ep >> 3 !== epRank || !pseudoMoves(pos).some((m) => m.enPassant)) pos.ep = null;
    }
    return { ok: true, fen: toFen(pos), corrected, legalCount: legalMoves(pos).length, inCheck: inCheck(pos) };
  }

  NC.Chess = { parseFen, toFen, legalMoves, makeMove, san, findUci, pvToSan, sanitize, inCheck };
})();
