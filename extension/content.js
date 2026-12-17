// Contrôleur : lit la position, la fait analyser, affiche flèche + panneau.
// Ne s'active que si l'extension est activée ET que l'URL est autorisée
// (vérifié en continu : Chess.com change de page sans recharger).
(() => {
  const NC = globalThis.NC;
  const TAG = '[NiceCheck]';
  const DEBOUNCE_MS = 300; // laisse les animations se terminer
  const TICK_MS = 1000;
  const VISIBLE_KEY = 'nicecheck.visible';
  const MAX_ENGINE_RESTARTS = 3;

  let settings = { ...NC.CONFIG.DEFAULTS };
  let active = false;
  let visible = true;

  const state = {
    override: null, // { side, placement } : trait forcé pour la position affichée
    lastKey: null, // FEN + orientation de la dernière position traitée
    current: null, // { fen, flipped, arrow } de l'analyse en cours
  };

  let panel = null;
  let engine = null;
  let engineRestarts = 0;
  let boardEl = null;
  let observer = null;
  let timer = null;

  // ---------- formatage ----------
  function formatEval(score) {
    if ('mate' in score) {
      const m = score.mate;
      if (m === 0) return { evalText: 'Mat', evalSide: 'n', evalTitle: '' };
      const who = m > 0 ? 'blancs' : 'noirs';
      return { evalText: `Mat en ${Math.abs(m)}`, evalSide: m > 0 ? 'w' : 'b', evalTitle: `Mat pour les ${who}` };
    }
    const v = score.cp / 100;
    const text = (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
    const side = Math.abs(v) < 0.3 ? 'n' : v > 0 ? 'w' : 'b';
    return { evalText: text, evalSide: side, evalTitle: 'Évaluation (point de vue des blancs)' };
  }

  // ---------- moteur ----------
  function startEngine() {
    engine = NC.createEngine({
      onInfo,
      onBestMove,
      onError(msg) {
        console.error(`${TAG} erreur moteur :`, msg);
        engine?.destroy();
        engine = null;
        panel?.update({ status: 'moteur en erreur' });
        if (engineRestarts++ < MAX_ENGINE_RESTARTS) {
          setTimeout(() => {
            if (!active || engine) return;
            startEngine();
            reanalyze();
          }, 1000);
        }
      },
    });
  }

  function onInfo(m) {
    const cur = state.current;
    if (!active || !cur || !m.pv.length) return;
    const sans = NC.Chess.pvToSan(cur.fen, m.pv, 12);
    cur.arrow = m.pv[0];
    if (boardEl) NC.drawArrow(boardEl, cur.arrow, cur.flipped);
    panel.update({
      best: sans[0] || m.pv[0],
      ...formatEval(m.score),
      depth: m.depth,
      pv: sans.join(' '),
      status: 'analyse…',
    });
  }

  function onBestMove(m) {
    const cur = state.current;
    if (!active || !cur) return;
    if (m.move && m.move !== cur.arrow) {
      cur.arrow = m.move;
      if (boardEl) NC.drawArrow(boardEl, cur.arrow, cur.flipped);
      panel.update({ best: NC.Chess.pvToSan(cur.fen, [m.move])[0] || m.move });
    }
    panel.update({ status: 'terminé' });
  }

  // ---------- lecture de la position ----------
  function update() {
    if (!active || !visible) return;
    let pos = NC.readPosition();
    if (!pos) return;

    const placement = pos.fen.split(' ')[0];
    if (state.override) {
      if (state.override.placement === placement) pos = NC.readPosition(state.override.side) || pos;
      else state.override = null; // la position a changé : retour au trait automatique
    }

    const v = NC.Chess.sanitize(pos.fen);
    if (!v.ok) {
      NC.clearArrow();
      panel.update({ status: `position illisible (${v.reason})` });
      return;
    }
    const fen = v.fen;
    const side = fen.split(' ')[1];
    const key = `${fen}|${pos.flipped}`;
    if (key === state.lastKey) return;

    // Même position, échiquier simplement retourné : on redessine la flèche.
    if (state.current && state.current.fen === fen) {
      state.lastKey = key;
      state.current.flipped = pos.flipped;
      NC.drawArrow(boardEl, state.current.arrow, pos.flipped);
      return;
    }

    state.lastKey = key;
    NC.clearArrow();
    const source = v.corrected ? 'corrigé (le roi adverse était en échec)' : pos.sideSource;
    panel.update({ side, manual: !!state.override, source });

    if (v.legalCount === 0) {
      state.current = null;
      engine?.stop();
      panel.update({
        best: v.inCheck ? 'Échec et mat' : 'Pat',
        evalText: v.inCheck ? (side === 'w' ? '0-1' : '1-0') : '½-½',
        evalSide: 'n',
        evalTitle: '',
        depth: null,
        pv: '',
        status: 'partie terminée',
      });
      return;
    }

    state.current = { fen, flipped: pos.flipped, arrow: null };
    panel.update({ best: '…', evalText: '…', evalSide: 'n', depth: null, pv: '', status: 'analyse…' });
    engine?.analyze(fen, { depth: settings.depth });
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(update, DEBOUNCE_MS);
  }

  // Force une nouvelle analyse de la position affichée.
  function reanalyze() {
    state.lastKey = null;
    state.current = null;
    schedule();
  }

  // Ignore les mutations causées par notre propre flèche.
  function isOwnMutation(rec) {
    if (NC.isOwnNode(rec.target)) return true;
    if (rec.type !== 'childList') return false;
    const nodes = [...rec.addedNodes, ...rec.removedNodes];
    return nodes.length > 0 && nodes.every(NC.isOwnNode);
  }

  // L'échiquier peut apparaître ou être remplacé à tout moment.
  function attach() {
    const board = NC.findBoard();
    if (board === boardEl) return;
    observer?.disconnect();
    observer = null;
    boardEl = board;
    state.current = null;
    state.lastKey = null;
    if (!board) {
      NC.clearArrow();
      panel.update({ status: 'échiquier introuvable' });
      return;
    }
    observer = new MutationObserver((recs) => {
      if (!recs.every(isOwnMutation)) schedule();
    });
    observer.observe(board, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    schedule();
  }

  // ---------- activation / désactivation ----------
  function activate() {
    active = true;
    engineRestarts = 0;
    panel = NC.createPanel({
      onClose: () => setVisible(false),
      onSide(side) {
        const pos = NC.readPosition();
        state.override = side && pos ? { side, placement: pos.fen.split(' ')[0] } : null;
        reanalyze();
      },
    });
    startEngine();
    applyVisible();
    attach();
    console.log(`${TAG} activé sur ${location.pathname}`);
  }

  function deactivate() {
    active = false;
    clearTimeout(timer);
    observer?.disconnect();
    observer = null;
    boardEl = null;
    engine?.destroy();
    engine = null;
    panel?.destroy();
    panel = null;
    NC.removeArrow();
    state.override = null;
    state.current = null;
    state.lastKey = null;
    console.log(`${TAG} désactivé (${settings.enabled ? 'page non autorisée' : 'désactivé dans les réglages'})`);
  }

  function shouldRun() {
    return settings.enabled && NC.isAllowedUrl(location.href);
  }

  function tick() {
    const want = shouldRun();
    if (want && !active) activate();
    else if (!want && active) deactivate();
    else if (active) attach();
  }

  // ---------- affichage / masquage (Alt+N) ----------
  function applyVisible() {
    if (!active) return;
    if (visible) {
      panel.show();
      reanalyze();
    } else {
      panel.hide();
      NC.clearArrow();
      engine?.stop();
      state.current = null;
    }
  }

  function setVisible(v) {
    visible = v;
    chrome.storage.local.set({ [VISIBLE_KEY]: v });
    applyVisible();
  }

  function isEditable(t) {
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (!active) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyN' && !isEditable(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        setVisible(!visible);
      }
    },
    true
  );

  // ---------- réglages (popup) ----------
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const old = settings;
    const next = { ...settings };
    for (const k of Object.keys(NC.CONFIG.DEFAULTS)) if (k in changes) next[k] = changes[k].newValue;
    settings = NC.normalizeSettings(next);
    tick();
    if (active && settings.depth !== old.depth) reanalyze();
  });

  // Le popup demande l'état de l'onglet.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'nicecheck-status') {
      sendResponse({ active, allowed: NC.isAllowedUrl(location.href), enabled: settings.enabled });
    }
  });

  // ---------- démarrage ----------
  Promise.all([NC.loadSettings(), chrome.storage.local.get(VISIBLE_KEY)]).then(([s, local]) => {
    settings = s;
    visible = local[VISIBLE_KEY] !== false;
    tick();
    setInterval(tick, TICK_MS);
  });
})();
