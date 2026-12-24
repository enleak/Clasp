const protectedApps =
  /^(?:com\.apple\.(?:Passwords|keychainaccess)|com\.agilebits\.|com\.1password\.|com\.bitwarden\.|com\.dashlane\.|org\.keepassxc\.|me\.proton\.pass|com\.lastpass\.)/i;
function excluded(app, options) {
  return (
    options.ignore.includes(app) ||
    (options.excludePasswords && protectedApps.test(app || ""))
  );
}
function sensitive(text) {
  if (!text) return false;
  return (
    /^\s*\d{4,8}\s*$/.test(text) ||
    /\b(?:otp|2fa|verification code|security code|one[- ]time(?: password| code)?)\s*(?:is|:|=)?\s*\d{3}[- ]?\d{3,5}\b/i.test(
      text,
    ) ||
    /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_|sk-(?:proj-)?|xox[baprs]-|AKIA|AIza)[\w-]{14,}/.test(
      text,
    ) ||
    /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}/.test(text) ||
    /\b(?:pass(?:word|wd)?|api[-_ ]?key|(?:access|refresh)[-_ ]?token|secret|token)["']?\s*[:=]\s*["']?[^\s"']{4,}|\bbearer\s+[a-z0-9_.-]{12,}/i.test(
      text,
    ) ||
    (/^\S{16,128}$/.test(text) &&
      /[A-Z]/.test(text) &&
      /[a-z]/.test(text) &&
      /\d/.test(text) &&
      /[!@#$%^&*]/.test(text) &&
      !text.includes("://"))
  );
}
function validKey(key) {
  return (
    typeof key === "string" &&
    /^(?:(?:Command|Control|Option|Shift)\+){1,4}[A-Z0-9]$/.test(key) &&
    new Set(key.split("+")).size === key.split("+").length &&
    /Command|Control|Option/.test(key) &&
    !/^Command\+[ACVXZQWH]$/.test(key)
  );
}
function plainFor(item, mode, dest, options) {
  if (item.kind !== "text") return item;
  const plain =
    mode === "plain" || (mode !== "rich" && options.plainApps.includes(dest));
  return plain ? { ...item, rich: undefined } : item;
}
function joinText(items, separator) {
  if (
    !items.length ||
    typeof separator !== "string" ||
    separator.length > 100 ||
    items.some((x) => x.kind !== "text")
  )
    throw Error("Select text");
  if (
    items.reduce(
      (n, x) => n + x.data.length,
      separator.length * (items.length - 1),
    ) > 262144
  )
    throw Error("Combined text too large");
  return items.map((x) => x.data).join(separator);
}
module.exports = { sensitive, excluded, plainFor, validKey, joinText };
