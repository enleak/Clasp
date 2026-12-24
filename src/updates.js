const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { createHash, verify } = require("node:crypto");
const { execFile } = require("node:child_process");
const run = require("node:util").promisify(execFile);
const asset = "Clasp-macOS-arm64.dmg";
const key = fs.readFileSync(path.join(__dirname, "release-public.pem"));
const stable = (v) =>
  typeof v === "string" && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v);
function newer(version, current) {
  if (!stable(version) || !stable(current)) return false;
  const next = version.split(".").map(Number),
    old = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (next[i] !== old[i]) return next[i] > old[i];
  return false;
}
function payload(version, file) {
  const hash = createHash("sha256"),
    buf = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, "r");
  try {
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)))
      hash.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return Buffer.from(["Clasp", version, asset, hash.digest("hex")].join("\n"));
}
function verifyFile(version, file, signature, publicKey = key) {
  if (
    !stable(version) ||
    !verify(null, payload(version, file), publicKey, signature)
  )
    throw Error("Invalid update signature");
}
async function latest() {
  const r = await fetch(
    "https://api.github.com/repos/enleak/Clasp/releases/latest",
    {
      signal: AbortSignal.timeout(15000),
      headers: { "User-Agent": "Clasp-update-check" },
    },
  );
  if (!r.ok) throw Error("Release unavailable");
  const data = await r.json();
  if (
    !/^v/.test(data.tag_name) ||
    !stable(data.tag_name.slice(1)) ||
    data.draft ||
    data.prerelease
  )
    throw Error("Unexpected release");
  return data.tag_name.slice(1);
}
async function download(version, folder) {
  if (!stable(version)) throw Error("Invalid version");
  const url =
    "https://github.com/enleak/Clasp/releases/download/v" +
    version +
    "/" +
    asset;
  const req = async (suffix = "") => {
    const r = await fetch(url + suffix, {
      signal: AbortSignal.timeout(180000),
    });
    if (!r.ok) throw Error("Download failed");
    return r;
  };
  const chunks = [];
  let length = 0;
  for await (const chunk of (await req(".sig")).body) {
    length += chunk.length;
    if (length > 256) throw Error("Invalid signature size");
    chunks.push(chunk);
  }
  const signature = Buffer.from(
    Buffer.concat(chunks).toString().trim(),
    "base64",
  );
  if (signature.length !== 64) throw Error("Invalid signature length");
  const file = path.join(folder, asset);
  const response = await req();
  const handle = await fs.promises.open(file, "wx", 0o600);
  try {
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 512 * 1024 * 1024) throw Error("Download too large");
      await handle.writeFile(chunk);
    }
  } finally {
    await handle.close();
  }
  verifyFile(version, file, signature);
  return file;
}
async function stage(file, version, work) {
  const volume = path.join(work, "volume"),
    staged = path.join(work, "Clasp.app");
  fs.mkdirSync(volume);
  await run("/usr/bin/hdiutil", [
    "attach",
    file,
    "-readonly",
    "-nobrowse",
    "-mountpoint",
    volume,
  ]);
  try {
    await run("/usr/bin/ditto", [path.join(volume, "Clasp.app"), staged]);
  } finally {
    await run("/usr/bin/hdiutil", ["detach", volume]);
    if (fs.existsSync(volume)) fs.rmdirSync(volume);
  }
  await run("/usr/bin/codesign", ["--verify", "--strict", "--deep", staged]);
  const info = JSON.parse(
    fs.readFileSync(
      path.join(staged, "Contents/Resources/app/package.json"),
      "utf8",
    ),
  );
  if (info.name !== "clasp" || info.version !== version)
    throw Error("Incorrect application version");
  return staged;
}
function replace(staged, app, backup) {
  if (fs.existsSync(backup)) throw Error("Backup already exists");
  fs.renameSync(app, backup);
  try {
    fs.renameSync(staged, app);
  } catch (e) {
    fs.renameSync(backup, app);
    throw e;
  }
}
async function install(version, current, beforeSwap) {
  if (!newer(version, current)) throw Error("Outdated release");
  const app = path.resolve(path.dirname(process.execPath), "../..");
  const dir = path.dirname(app);
  if (
    path.basename(app) !== "Clasp.app" ||
    !["/Applications", path.join(os.homedir(), "Applications")].includes(dir)
  )
    throw Error("Install Clasp in Applications first");
  const work = fs.mkdtempSync(path.join(dir, ".clasp-update-"));
  const backup = path.join(work, "previous.app");
  try {
    const file = await download(version, work);
    const staged = await stage(file, version, work);
    beforeSwap();
    replace(staged, app, backup);
    try {
      fs.unlinkSync(file);
    } catch {}
    return backup;
  } catch (err) {
    // Never delete a mounted volume or a backup after a failed swap.
    if (!fs.existsSync(backup) && !fs.existsSync(path.join(work, "volume")))
      fs.rmSync(work, { recursive: true, force: true });
    throw err;
  }
}
module.exports = {
  latest,
  newer,
  install,
  payload,
  verifyFile,
  stage,
  replace,
  download,
};
