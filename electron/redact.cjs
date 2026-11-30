const secrets = new Set();
function registerSecrets(env) {
  for (const [key, value] of Object.entries(env || {}))
    if (
      /PASSWORD|PASSWD|SECRET|TOKEN|SAP_USERNAME|SAP_COMPANY_DB|USERNAME|COMPANYDB/i.test(
        key,
      ) &&
      typeof value === "string" &&
      value.length
    ) {
      for (const variant of [
        value,
        JSON.stringify(value).slice(1, -1),
        encodeURIComponent(value),
      ])
        secrets.add(variant);
    }
}
function redactText(value) {
  let text = String(value ?? "");
  for (const secret of [...secrets].sort((a, b) => b.length - a.length))
    text = text.split(secret).join("[protegido]");
  return text;
}
function safeMessage(error) {
  return redactText(error instanceof Error ? error.message : error);
}
function redactData(value) {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(redactData);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        /password|passwd|secret|token|sessionid|b1session/i.test(key)
          ? "[protegido]"
          : redactData(item),
      ]),
    );
  return value;
}
module.exports = { registerSecrets, redactText, safeMessage, redactData };
