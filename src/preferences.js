// Local configuration for a stopped instance. Never print clipboard content.
function applyPreferences(args, config, history, app, safeStorage) {
  const limitArg = args.find(s => s.startsWith("--history-limit="));
  if (limitArg) {
    const n = Number(limitArg.split("=")[1]);
    if (![30, 80, 200, 500].includes(n) || n < history.items.length)
      throw Error("Choose a supported limit that can retain current history");
    history.limit = config.options.limit = n;
  }
  if (args.includes("--remember-history")) {
    if (!safeStorage.isEncryptionAvailable()) throw Error("Keychain unavailable");
    const sample = "Clasp encryption test";
    if (safeStorage.decryptString(safeStorage.encryptString(sample)) !== sample)
      throw Error("Encryption verification failed");
    config.options.persist = true;
    if (!config.hasVault()) config.save(history);
  }
  if (limitArg || args.includes("--remember-history")) config.saveSettings();
  if (args.includes("--launch-at-login"))
    app.setLoginItemSettings({ openAtLogin: true });
  return {
    limit: history.limit,
    encryptedHistory: config.options.persist && config.hasVault(),
    launchAtLogin: app.getLoginItemSettings().openAtLogin,
    automaticCapture: config.options.autoStart,
  };
}
module.exports = applyPreferences;
