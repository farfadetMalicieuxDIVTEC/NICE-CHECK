// Page moteur, chargée dans une iframe invisible injectée sur Chess.com.
// Elle fait tourner Stockfish (WASM mono-thread) dans un Worker et parle UCI.
//
// Communication avec le content script via un MessageChannel : le content
// script envoie { type: 'nicecheck-init' } avec un port ; ensuite tout passe
// par ce port (les messages ne transitent donc pas par la fenêtre de la page).
//
// Commandes reçues :  { type: 'analyze', id, fen, depth?, movetime? }
//                     { type: 'stop' }
// Messages émis :     { type: 'ready' }
//                     { type: 'info', id, depth, score: {cp}|{mate}, pv: [...] }  (score du point de vue des blancs)
//                     { type: 'bestmove', id, move, ponder }
//                     { type: 'error', message }
(() => {
  const WORKER_URL = 'stockfish/stockfish-19-lite-single.js';
  const ALLOWED_PARENT_ORIGIN = /^https:\/\/(www\.)?chess\.com$/;
  const DEFAULT_DEPTH = 15;

  let emit = () => {};
  let worker = null;
  let engineReady = false;
  let current = null; // recherche en cours : { id, fen, turn, stopped }
  let pending = null; // prochaine recherche à lancer

  function cmd(s) {
    worker.postMessage(s);
  }

  function startWorker() {
    worker = new Worker(WORKER_URL);
    worker.onmessage = (e) => {
      if (typeof e.data === 'string') onLine(e.data); // ignore les messages de progression du chargement
    };
    worker.onerror = (e) => emit({ type: 'error', message: e.message || 'erreur du Worker Stockfish' });
    cmd('uci');
  }

  function parseInfo(line, turn) {
    const t = line.trim().split(/\s+/);
    let depth = null, score = null, pv = null, bound = false;
    for (let i = 1; i < t.length; i++) {
      switch (t[i]) {
        case 'depth':
          depth = +t[++i];
          break;
        case 'score': {
          const kind = t[++i];
          const val = +t[++i];
          if (kind === 'cp' || kind === 'mate') score = { [kind]: val };
          if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') {
            bound = true;
            i++;
          }
          break;
        }
        case 'pv':
          pv = t.slice(i + 1);
          i = t.length;
          break;
      }
    }
    if (!score || !pv || !pv.length || bound) return null;
    // UCI donne le score du point de vue du camp au trait : on le ramène aux blancs.
    const sign = turn === 'b' ? -1 : 1;
    const white = 'cp' in score ? { cp: score.cp * sign } : { mate: score.mate * sign };
    return { depth, score: white, pv };
  }

  function onLine(line) {
    if (line === 'uciok') {
      cmd('isready');
    } else if (line === 'readyok') {
      if (engineReady) return;
      engineReady = true;
      cmd('ucinewgame');
      emit({ type: 'ready' });
      startNext();
    } else if (line.startsWith('info ')) {
      if (!current || current.stopped) return;
      const info = parseInfo(line, current.turn);
      if (info) emit({ type: 'info', id: current.id, ...info });
    } else if (line.startsWith('bestmove')) {
      const [, move, , ponder] = line.trim().split(/\s+/);
      const job = current;
      current = null;
      if (job && !job.stopped) {
        emit({
          type: 'bestmove',
          id: job.id,
          move: move && move !== '(none)' ? move : null,
          ponder: ponder || null,
        });
      }
      startNext();
    }
  }

  function startNext() {
    if (!engineReady || current || !pending) return;
    current = pending;
    pending = null;
    cmd(`position fen ${current.fen}`);
    cmd(current.movetime ? `go movetime ${current.movetime}` : `go depth ${current.depth}`);
  }

  // Interrompt la recherche en cours ; son bestmove sera ignoré.
  function stopCurrent() {
    if (current && !current.stopped) {
      current.stopped = true;
      cmd('stop');
    }
  }

  function analyze({ id, fen, depth, movetime }) {
    if (typeof fen !== 'string' || !fen.trim()) return;
    pending = {
      id,
      fen: fen.trim(),
      turn: fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w',
      depth: Number.isInteger(depth) && depth > 0 ? depth : DEFAULT_DEPTH,
      movetime: Number.isInteger(movetime) && movetime > 0 ? movetime : null,
      stopped: false,
    };
    if (current) stopCurrent(); // le prochain bestmove relancera startNext()
    else startNext();
  }

  function onCommand(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'analyze') analyze(msg);
    else if (msg.type === 'stop') {
      pending = null;
      stopCurrent();
    }
  }

  if (window.parent !== window) {
    // Mode normal : dans l'iframe injectée par le content script.
    let port = null;
    window.addEventListener('message', (e) => {
      if (port || e.source !== window.parent || !ALLOWED_PARENT_ORIGIN.test(e.origin)) return;
      if (!e.data || e.data.type !== 'nicecheck-init' || !e.ports[0]) return;
      port = e.ports[0];
      emit = (m) => port.postMessage(m);
      port.onmessage = (ev) => onCommand(ev.data);
      startWorker();
    });
  } else {
    // Mode autotest : page ouverte directement (chrome-extension://<id>/engine.html).
    const out = document.getElementById('log');
    const log = (s) => (out.textContent += s + '\n');
    const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 4';
    emit = (m) => {
      if (m.type === 'info') {
        const s = 'mate' in m.score ? `mat ${m.score.mate}` : (m.score.cp / 100).toFixed(2);
        log(`profondeur ${m.depth}  score ${s}  pv ${m.pv.slice(0, 6).join(' ')}`);
      } else log(JSON.stringify(m));
    };
    log(`Autotest Stockfish — FEN : ${FEN}  (attendu : h5f7, mat)`);
    startWorker();
    analyze({ id: 1, fen: FEN, depth: 12 });
  }
})();
