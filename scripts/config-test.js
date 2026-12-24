'use strict';

const { app } = require('electron');
const cfg = require('../src/main/config');

app.whenReady().then(() => {
  const results = {};
  try {
    const base = cfg.getConfig();
    results.defaults = {
      adFree: base.adFree,
      dearrow: base.dearrow,
      filters: Object.keys(base.filters).length,
      appearance: Object.keys(base.appearance).length,
      player: Object.keys(base.player).length,
      page: Object.keys(base.page).length,
      privacy: Object.keys(base.privacy).length,
    };

    cfg.setSetting('filters.keywords', 'trailer, reaction');
    cfg.setSetting('player.loopCount', 5);
    cfg.setSetting('appearance.amoled', true);
    results.afterSet = {
      keywords: cfg.getConfig().filters.keywords,
      loopCount: cfg.getConfig().player.loopCount,
      amoled: cfg.getConfig().appearance.amoled,
      valid: cfg.isValidSettingPath('filters.keywords'),
      invalid: cfg.isValidSettingPath('window.width'),
    };

    const exported = cfg.exportConfig();
    results.exportLength = exported.length;
    const imported = cfg.importConfig(exported);
    results.afterImport = {
      keywords: imported.filters.keywords,
      loopCount: imported.player.loopCount,
      amoled: imported.appearance.amoled,
    };

    let rejected = false;
    try { cfg.importConfig('{bad json'); } catch { rejected = true; }
    results.rejectsBadJson = rejected;

    cfg.resetConfig({ immediate: true });
    results.afterReset = {
      keywords: cfg.getConfig().filters.keywords,
      amoled: cfg.getConfig().appearance.amoled,
    };
  } catch (err) {
    results.error = err && err.stack ? err.stack : String(err);
  }
  console.log('CONFIG_TEST ' + JSON.stringify(results));
  setTimeout(() => app.quit(), 100);
});
