const { execFile } = require("node:child_process");
const path = require("node:path");
function recognize(data) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      path.join(path.dirname(process.execPath), "ClaspVision"),
      [],
      { timeout: 25000, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        try {
          const { text, codes } = JSON.parse(stdout);
          resolve({
            ocr: text.slice(0, 32768),
            codes: codes.slice(0, 8).map((x) => x.slice(0, 4096)),
          });
        } catch (e) {
          reject(e);
        }
      },
    );
    child.stdin.on("error", () => {});
    child.stdin.end(data);
  });
}
module.exports = { recognize };
