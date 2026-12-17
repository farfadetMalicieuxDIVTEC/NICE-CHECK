// Réglages et garde-fou sur les URL, partagés par le content script et le popup.
(() => {
  const NC = (globalThis.NC = globalThis.NC || {});

  NC.CONFIG = {
    // Seules pages où l'extension a le droit de s'activer : parties contre
    // l'ordinateur et échiquier d'analyse. Jamais les parties contre des joueurs.
    // (Garder cohérent avec "matches" dans manifest.json.)
    ALLOWED_HOST: 'www.chess.com',
    ALLOWED_PATHS: [/^\/play\/computer(\/|$)/, /^\/analysis(\/|$)/],
    DEFAULTS: { enabled: true, depth: 15 },
    DEPTH_MIN: 8,
    DEPTH_MAX: 24,
  };

  NC.isAllowedUrl = function isAllowedUrl(url) {
    try {
      const u = new URL(url);
      return (
        u.protocol === 'https:' &&
        u.hostname === NC.CONFIG.ALLOWED_HOST &&
        NC.CONFIG.ALLOWED_PATHS.some((re) => re.test(u.pathname))
      );
    } catch {
      return false;
    }
  };

  NC.normalizeSettings = function normalizeSettings(s) {
    const { DEFAULTS, DEPTH_MIN, DEPTH_MAX } = NC.CONFIG;
    const depth = Math.round(Number(s?.depth));
    return {
      enabled: typeof s?.enabled === 'boolean' ? s.enabled : DEFAULTS.enabled,
      depth: Number.isFinite(depth) ? Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, depth)) : DEFAULTS.depth,
    };
  };

  NC.loadSettings = async function loadSettings() {
    return NC.normalizeSettings(await chrome.storage.sync.get(NC.CONFIG.DEFAULTS));
  };
})();
