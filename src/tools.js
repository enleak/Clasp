const { isIP } = require("node:net");
const { TextDecoder } = require("node:util");

function web(value) {
  const url = new URL(value.trim());
  if (!["http:", "https:"].includes(url.protocol)) throw Error("Use a web URL");
  return url;
}
function clean(value) {
  const url = web(value);
  for (const key of [...url.searchParams.keys()])
    if (
      /^(utm_.*|fbclid|gclid|dclid|msclkid|mc_eid|mc_cid|igshid|twclid|ttclid)$/i.test(
        key,
      )
    )
      url.searchParams.delete(key);
  return url.href;
}
function indicators(input) {
  const found = new Set();
  for (const match of input.matchAll(/\bhttps?:\/\/[^\s<>"']+|[\w.:-]+/gi)) {
    let part = match[0].replace(/[.,;)]+$/g, "");
    if (/^https?:/i.test(part)) {
      try {
        web(part);
        found.add(part);
      } catch {}
      continue;
    }
    if (isIP(part)) {
      found.add(part);
      continue;
    }
    part = part.replace(/:\d+$/, "").replace(/^:+|:+$/g, "");
    if (
      isIP(part) ||
      (part.length <= 253 &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(part))
    )
      found.add(part);
  }
  if (!found.size) throw Error("No indicators");
  return [...found].join("\n");
}

function transform(op, value) {
  if (typeof value !== "string" || !value.length || value.length > 262144)
    throw Error("Check input length");
  const v = value.trim();
  let out;
  switch (op) {
    case "upper":
      out = value.toUpperCase();
      break;
    case "lower":
      out = value.toLowerCase();
      break;
    case "title":
      out = value
        .toLowerCase()
        .replace(/(^|[^\p{L}\p{N}])\p{L}/gu, (s) => s.toUpperCase());
      break;
    case "trim":
      out = v.replace(/[ \t]+$/gm, "");
      break;
    case "lines":
      out = v.replace(/\s+/g, " ");
      break;
    case "clean":
      out = clean(v);
      break;
    case "json": {
      const data = JSON.parse(v);
      // Bound indentation before stringifying deeply nested input.
      const stack = [[data, 0]];
      while (stack.length) {
        const [x, depth] = stack.pop();
        if (depth > 50) throw Error("Too deep");
        if (
          typeof x === "number" &&
          (!Number.isFinite(x) ||
            (Number.isInteger(x) && !Number.isSafeInteger(x)))
        )
          throw Error("Unsafe number");
        if (x && typeof x === "object")
          for (const item of Object.values(x)) stack.push([item, depth + 1]);
      }
      out = JSON.stringify(data, null, 2);
      break;
    }
    case "encode":
      out = encodeURIComponent(value);
      break;
    case "decode":
      out = decodeURIComponent(value);
      break;
    case "base64":
      out = Buffer.from(value).toString("base64");
      break;
    case "unbase64": {
      const code = v.replace(/\s/g, "");
      const bytes = Buffer.from(code, "base64");
      if (
        !code ||
        bytes.toString("base64").replace(/=+$/, "") !==
          code.replace(/=+$/, "") ||
        (code.includes("=") && code !== bytes.toString("base64"))
      )
        throw Error("Invalid Base64");
      out = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      break;
    }
    case "timestamp":
      if (!/^-?\d{1,13}$/.test(v)) throw Error("Use seconds or milliseconds");
      out = new Date(
        Number(v) * (v.replace("-", "").length <= 10 ? 1000 : 1),
      ).toISOString();
      break;
    case "indicators":
      out = indicators(value);
      break;
    case "defang":
      out = value
        .replace(/https?:\/\//gi, (p) =>
          p.length === 8 ? "hxxps://" : "hxxp://",
        )
        .replace(/(?<!\[)\.(?!\])/g, "[.]");
      break;
    case "markdown": {
      const url = web(v);
      out =
        "[" +
        url.hostname +
        "](" +
        url.href.replaceAll("(", "%28").replaceAll(")", "%29") +
        ")";
      break;
    }
    default:
      throw Error("Unknown action");
  }
  if (!out || out.includes("\0") || out.length > 262144)
    throw Error("Output unavailable");
  return out;
}
module.exports = { transform };
