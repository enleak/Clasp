// Keep the signing key outside the checkout and app. Never package it.
const crypto = require("node:crypto"),
  fs = require("node:fs"),
  path = require("node:path");
const key = path.join(
  require("node:os").homedir(),
  ".config",
  "clasp-releases",
  "signing.pem",
);
const pub = "src/release-public.pem";
if (process.argv[2] === "--init") {
  if (fs.existsSync(pub) || fs.existsSync(key))
    throw Error("Signing identity already exists");
  fs.mkdirSync(path.dirname(key), { recursive: true, mode: 0o700 });
  const pair = crypto.generateKeyPairSync("ed25519");
  fs.writeFileSync(
    key,
    pair.privateKey.export({ type: "pkcs8", format: "pem" }),
    { mode: 0o600, flag: "wx" },
  );
  fs.writeFileSync(
    pub,
    pair.publicKey.export({ type: "spki", format: "pem" }),
    { flag: "wx" },
  );
} else {
  const version = require("../package.json").version;
  const file = "dist/Clasp-macOS-arm64.dmg";
  const { payload, verifyFile } = require("../src/updates");
  const signature = crypto.sign(
    null,
    payload(version, file),
    fs.readFileSync(key),
  );
  verifyFile(version, file, signature);
  fs.writeFileSync(file + ".sig", signature.toString("base64") + "\n");
}
