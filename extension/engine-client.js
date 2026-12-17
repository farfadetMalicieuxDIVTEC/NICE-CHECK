// Côté content script : injecte l'iframe moteur et dialogue avec elle.
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});
  const ENGINE_URL = chrome.runtime.getURL('engine.html');
  const ENGINE_ORIGIN = new URL(ENGINE_URL).origin;

  // handlers : { onReady, onInfo, onBestMove, onError }
  NC.createEngine = function createEngine(handlers = {}) {
    const iframe = document.createElement('iframe');
    iframe.src = ENGINE_URL;
    iframe.tabIndex = -1;
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText =
      'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;';

    const channel = new MessageChannel();
    const port = channel.port1;
    let nextId = 1;
    let currentId = 0;

    port.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'ready') handlers.onReady?.();
      else if (m.type === 'info' && m.id === currentId) handlers.onInfo?.(m);
      else if (m.type === 'bestmove' && m.id === currentId) handlers.onBestMove?.(m);
      else if (m.type === 'error') handlers.onError?.(m.message);
    };

    iframe.addEventListener(
      'load',
      () => iframe.contentWindow.postMessage({ type: 'nicecheck-init' }, ENGINE_ORIGIN, [channel.port2]),
      { once: true }
    );
    (document.body || document.documentElement).appendChild(iframe);

    // Les messages envoyés avant le chargement de l'iframe restent en file dans le port.
    return {
      analyze(fen, { depth, movetime } = {}) {
        currentId = nextId++;
        port.postMessage({ type: 'analyze', id: currentId, fen, depth, movetime });
        return currentId;
      },
      stop() {
        currentId = 0;
        port.postMessage({ type: 'stop' });
      },
      destroy() {
        port.close();
        iframe.remove();
      },
    };
  };
})();
