const { registerSecrets, redactText, redactData } = require("./redact.cjs");
const https = require("node:https");
const { payload } = require("./domain.cjs");
class SapError extends Error {
  constructor(message, status, uncertain = false) {
    super(redactText(message));
    this.status = status;
    this.uncertain = uncertain;
  }
}
function createServiceLayer(config, transport) {
  registerSecrets({
    SAP_PASSWORD: config.password,
    SAP_USERNAME: config.username,
    SAP_COMPANY_DB: config.companyDb,
  });
  const cookies = new Map();
  const base = new URL(config.baseUrl);
  if (base.protocol !== "https:")
    throw new Error("SAP_BASE_URL deve usar HTTPS.");
  async function request(route, method = "POST", body) {
    if (transport) return transport(route, method, body);
    const url = new URL(route, base);
    return new Promise((resolve, reject) => {
      const content = body === undefined ? undefined : JSON.stringify(body);
      const req = https.request(
        url,
        {
          method,
          headers: {
            Accept: "application/json",
            ...(content
              ? {
                  "Content-Type": "application/json",
                  "Content-Length": Buffer.byteLength(content),
                }
              : {}),
            ...(cookies.size
              ? {
                  Cookie: Array.from(cookies, ([k, v]) => `${k}=${v}`).join(
                    "; ",
                  ),
                }
              : {}),
          },
        },
        (res) => {
          const set = res.headers["set-cookie"];
          for (const cookie of set || []) {
            const pair = cookie.split(";", 1)[0];
            const i = pair.indexOf("=");
            if (i > 0) cookies.set(pair.slice(0, i), pair.slice(i + 1));
          }
          let raw = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            raw += chunk;
            if (raw.length > 5 * 1024 * 1024)
              res.destroy(new Error("Resposta SAP excede o limite."));
          });
          res.on("error", (e) =>
            reject(
              new SapError(
                e.message,
                0,
                method === "POST" && route === "Orders",
              ),
            ),
          );
          res.on("aborted", () =>
            reject(
              new SapError("Resposta SAP interrompida.", 0, route === "Orders"),
            ),
          );
          res.on("end", () => {
            let data;
            try {
              data = raw ? JSON.parse(raw) : null;
            } catch {
              data = null;
            }
            if (res.statusCode < 200 || res.statusCode >= 300) {
              const msg = data?.error?.message;
              const detail = typeof msg === "string" ? msg : msg?.value;
              const code = data?.error?.code;
              const uncertain =
                route === "Orders" &&
                (res.statusCode >= 500 || res.statusCode === 408);
              return reject(
                new SapError(
                  `${code != null ? `[${code}] ` : ""}${detail || `Service Layer retornou HTTP ${res.statusCode}`}`,
                  res.statusCode,
                  uncertain,
                ),
              );
            }
            if (raw && data === null)
              return reject(
                new SapError(
                  "Resposta inválida do Service Layer.",
                  res.statusCode,
                  route === "Orders",
                ),
              );
            resolve(data);
          });
        },
      );
      req.setTimeout(config.timeoutMs || 60000, () =>
        req.destroy(new Error("Tempo limite da requisição excedido.")),
      );
      req.on("error", (e) =>
        reject(new SapError(e.message, 0, route === "Orders")),
      );
      req.end(content);
    });
  }
  async function login() {
    const result = await request("Login", "POST", {
      CompanyDB: config.companyDb,
      Password: config.password,
      UserName: config.username,
    });
    if (!result?.SessionId)
      throw new Error("Login sem SessionId. Verifique o Service Layer.");
    if (!cookies.has("B1SESSION")) cookies.set("B1SESSION", result.SessionId);
    return { connected: true };
  }
  async function logout() {
    try {
      await request("Logout");
    } finally {
      cookies.clear();
    }
  }
  async function ping() {
    await login();
    await logout();
    return { connected: true };
  }
  async function getTaxId(cardCode) {
    const key = encodeURIComponent(
      String(cardCode).replaceAll("'", "''"),
    ).replaceAll("'", "%27");
    const result = await request(
      `BusinessPartners('${key}')?$select=U_UPPTaxId`,
      "GET",
    );
    const { taxFields } = require("./domain.cjs");
    taxFields(result?.U_UPPTaxId);
    return result.U_UPPTaxId.trim();
  }
  async function createOrder(row, taxId) {
    const result = await request("Orders", "POST", payload(row, taxId));
    if (!Number.isSafeInteger(result?.DocEntry) || result.DocEntry <= 0)
      throw new SapError(
        "SAP não confirmou o DocEntry do pedido. Confira no SAP antes de reenviar.",
        0,
        true,
      );
    return redactData(result);
  }
  return { login, logout, ping, getTaxId, createOrder };
}
module.exports = { createServiceLayer, SapError };
