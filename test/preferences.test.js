const test = require("node:test");
const assert = require("node:assert/strict");
const configure = require("../src/preferences");

function fixture() {
  let vault = false, login = false;
  const settings = {
    options: { persist: false, autoStart: false, limit: 80 },
    saveSettings() {},
    save() { vault = true; },
    hasVault: () => vault,
  };
  const history = {items: [], limit: 80};
  const app = {
    getLoginItemSettings: () => ({openAtLogin: login}),
    setLoginItemSettings: opts => { login = opts.openAtLogin; },
  };
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(value),
    decryptString: value => value.toString(),
  };
  return { run: args => configure(args, settings, history, app, storage), settings, storage };
}
test("remember 500 items and launch without enabling automatic capture", () => {
  const {run, settings} = fixture();
  const result = run(["--history-limit=500", "--remember-history", "--launch-at-login"]);
  assert.deepEqual(result, {limit:500, encryptedHistory:true, launchAtLogin:true, automaticCapture:false});
  settings.save = () => assert.fail("must not replace an existing vault");
  assert.deepEqual(run(["--remember-history"]),result);
});
test("refuse persistence if the keychain is unavailable", () => {
  const {run, storage, settings} = fixture();
  storage.isEncryptionAvailable = () => false;
  assert.throws(() => run(["--remember-history"]));
  assert.equal(settings.options.persist,false);
  assert.equal(settings.hasVault(),false);
});
