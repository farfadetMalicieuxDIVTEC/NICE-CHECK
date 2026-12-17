(() => {
  const NC = globalThis.NC;
  const { DEPTH_MIN, DEPTH_MAX } = NC.CONFIG;

  const $enabled = document.getElementById('enabled');
  const $depth = document.getElementById('depth');
  const $depthValue = document.getElementById('depthValue');
  const $status = document.getElementById('status');

  $depth.min = DEPTH_MIN;
  $depth.max = DEPTH_MAX;

  function setStatus(text, cls = '') {
    $status.textContent = text;
    $status.className = `status ${cls}`;
  }

  async function refreshStatus() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !NC.isAllowedUrl(tab.url || '')) {
      setStatus('Inactif : page non autorisée.');
      return;
    }
    if (!$enabled.checked) {
      setStatus('Désactivé.');
      return;
    }
    try {
      const r = await chrome.tabs.sendMessage(tab.id, { type: 'nicecheck-status' });
      setStatus(r?.active ? 'Actif sur cet onglet.' : 'En cours d’activation…', r?.active ? 'on' : '');
    } catch {
      // Arrivé ici sans rechargement (navigation interne) : le script n'est pas injecté.
      setStatus('Page autorisée : rechargez-la pour activer l’analyse.', 'warn');
    }
  }

  NC.loadSettings().then((s) => {
    $enabled.checked = s.enabled;
    $depth.value = s.depth;
    $depthValue.textContent = s.depth;
    refreshStatus();
  });

  $enabled.addEventListener('change', async () => {
    await chrome.storage.sync.set({ enabled: $enabled.checked });
    setTimeout(refreshStatus, 300);
  });

  $depth.addEventListener('input', () => {
    $depthValue.textContent = $depth.value;
  });
  $depth.addEventListener('change', () => {
    chrome.storage.sync.set({ depth: Number($depth.value) });
  });
})();
