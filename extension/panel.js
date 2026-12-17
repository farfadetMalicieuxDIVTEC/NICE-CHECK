// Petit panneau déplaçable (dans un Shadow DOM pour être isolé du CSS de Chess.com).
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});
  const POS_KEY = 'nicecheck.panelPos';

  const CSS = `
    :host { all: initial; }
    .panel {
      position: fixed; z-index: 2147483000; width: 250px;
      font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
      color: #eeeded; background: #262421; border: 1px solid #3c3a37;
      border-radius: 8px; box-shadow: 0 6px 24px rgba(0,0,0,.45); user-select: none;
    }
    .panel[hidden] { display: none; }
    .head {
      display: flex; align-items: center; gap: 6px; padding: 6px 8px;
      background: #1e1c1a; border-radius: 8px 8px 0 0; cursor: move;
    }
    .title { font-weight: 600; flex: 1; }
    .kbd { font-size: 11px; color: #9a9894; }
    .close {
      all: unset; cursor: pointer; width: 18px; text-align: center;
      color: #9a9894; font-size: 16px; line-height: 18px; border-radius: 4px;
    }
    .close:hover { color: #fff; background: #3c3a37; }
    .body { padding: 8px 10px 10px; }
    .main { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .best { font-size: 26px; font-weight: 700; letter-spacing: .5px; }
    .eval {
      min-width: 56px; padding: 3px 8px; border-radius: 4px; text-align: center;
      font-weight: 700; font-variant-numeric: tabular-nums;
    }
    .eval.w { background: #f0f0f0; color: #1e1c1a; }
    .eval.b { background: #111; color: #f0f0f0; border: 1px solid #444; }
    .eval.n { background: #3c3a37; color: #eeeded; }
    .meta { display: flex; justify-content: space-between; margin-top: 4px; color: #9a9894; font-size: 12px; }
    .pv {
      margin-top: 6px; padding: 5px 6px; background: #1e1c1a; border-radius: 4px;
      font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #cfcdca;
      min-height: 16px; word-break: break-word; user-select: text;
    }
    .side { display: flex; align-items: center; gap: 4px; margin-top: 8px; font-size: 12px; }
    .side span { color: #9a9894; margin-right: 2px; }
    .side button {
      all: unset; cursor: pointer; padding: 2px 7px; border-radius: 4px;
      background: #3c3a37; color: #eeeded; font-size: 12px;
    }
    .side button:hover { background: #4b4845; }
    .side button.on { background: #81b64c; color: #fff; }
    .source { margin-top: 3px; color: #7d7b77; font-size: 11px; }
  `;

  const HTML = `
    <div class="panel" hidden>
      <div class="head">
        <span class="title">NiceCheck</span>
        <span class="kbd">Alt+N</span>
        <button class="close" title="Masquer (Alt+N)">×</button>
      </div>
      <div class="body">
        <div class="main">
          <div class="best">—</div>
          <div class="eval n">…</div>
        </div>
        <div class="meta"><span class="depth"></span><span class="status"></span></div>
        <div class="pv"></div>
        <div class="side">
          <span>Trait :</span>
          <button data-side="auto">Auto</button>
          <button data-side="w">Blancs</button>
          <button data-side="b">Noirs</button>
        </div>
        <div class="source"></div>
      </div>
    </div>
  `;

  // handlers : { onSide(side|null), onClose() }
  NC.createPanel = function createPanel(handlers = {}) {
    const host = document.createElement('div');
    host.setAttribute('data-nicecheck', 'panel');
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${CSS}</style>${HTML}`;
    document.documentElement.appendChild(host);

    const $ = (sel) => root.querySelector(sel);
    const panel = $('.panel');
    const el = {
      best: $('.best'), eval: $('.eval'), depth: $('.depth'), status: $('.status'),
      pv: $('.pv'), source: $('.source'), sideButtons: [...root.querySelectorAll('.side button')],
    };

    // --- position (déplaçable, mémorisée) ---
    function place(x, y) {
      const w = panel.offsetWidth || 250, h = panel.offsetHeight || 160;
      x = Math.min(Math.max(0, x), window.innerWidth - w);
      y = Math.min(Math.max(0, y), window.innerHeight - h);
      panel.style.left = `${x}px`;
      panel.style.top = `${y}px`;
      return { x, y };
    }
    place(window.innerWidth - 270, 80);
    chrome.storage.local.get(POS_KEY).then((r) => {
      if (r[POS_KEY]) place(r[POS_KEY].x, r[POS_KEY].y);
    });

    const head = $('.head');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.close')) return;
      const rect = panel.getBoundingClientRect();
      const dx = e.clientX - rect.left, dy = e.clientY - rect.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => place(ev.clientX - dx, ev.clientY - dy);
      const up = (ev) => {
        head.removeEventListener('pointermove', move);
        head.removeEventListener('pointerup', up);
        chrome.storage.local.set({ [POS_KEY]: place(ev.clientX - dx, ev.clientY - dy) });
      };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
    });
    const onResize = () => place(panel.offsetLeft, panel.offsetTop);
    window.addEventListener('resize', onResize);

    $('.close').addEventListener('click', () => handlers.onClose?.());
    for (const b of el.sideButtons) {
      b.addEventListener('click', () => handlers.onSide?.(b.dataset.side === 'auto' ? null : b.dataset.side));
    }

    // --- rendu ---
    function update(s) {
      if ('best' in s) el.best.textContent = s.best || '—';
      if ('evalText' in s) {
        el.eval.textContent = s.evalText || '…';
        el.eval.className = `eval ${s.evalSide || 'n'}`;
        el.eval.title = s.evalTitle || '';
      }
      if ('depth' in s) el.depth.textContent = s.depth ? `Profondeur ${s.depth}` : '';
      if ('status' in s) el.status.textContent = s.status || '';
      if ('pv' in s) el.pv.textContent = s.pv || '';
      if ('side' in s || 'manual' in s) {
        for (const b of el.sideButtons) {
          const v = b.dataset.side;
          b.classList.toggle('on', s.manual ? v === s.side : v === 'auto');
        }
      }
      if ('source' in s) {
        const who = s.side === 'b' ? 'noirs' : 'blancs';
        el.source.textContent = s.source ? `Trait aux ${who} — ${s.source}` : '';
      }
    }

    return {
      update,
      show() { panel.hidden = false; place(panel.offsetLeft, panel.offsetTop); },
      hide() { panel.hidden = true; },
      destroy() {
        window.removeEventListener('resize', onResize);
        host.remove();
      },
    };
  };
})();
