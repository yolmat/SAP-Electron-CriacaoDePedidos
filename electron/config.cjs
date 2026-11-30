const path = require("node:path");
const fs = require("node:fs");
const dotenv = require("dotenv");
const { registerSecrets } = require("./redact.cjs");
// Snapshot privado: mantém a precedência anterior sem herdar SAP_* no Preload/Renderer.
const inherited = { ...process.env };
for (const key of Object.keys(inherited))
  if (key.startsWith("SAP_")) delete process.env[key];
function loadEnvironment(app) {
  if (process.type && process.type !== "browser")
    throw new Error("Configuração disponível somente no processo principal.");
  let parsed;
  if (app.isPackaged) {
    try {
      if (!process.resourcesPath) throw new Error();
      parsed = dotenv.parse(
        require("./secure-runtime.cjs")(
          path.join(process.resourcesPath, ".env.enc"),
        ),
      );
    } catch {
      throw new Error(
        "Não foi possível carregar a configuração protegida. Reinstale o pacote completo.",
      );
    }
  } else {
    const external = path.join(app.getAppPath(), ".env");
    const fallback = path.join(app.getPath("userData"), ".env");
    const file = fs.existsSync(external) ? external : fallback;
    parsed = dotenv.parse(fs.existsSync(file) ? fs.readFileSync(file) : "");
  }
  const env = { ...parsed, ...inherited };
  for (const key of Object.keys(parsed)) delete process.env[key];
  registerSecrets(env);
  return env;
}
function loadConfig(app) {
  const env = loadEnvironment(app);
  const config = {
    baseUrl: env.SAP_BASE_URL,
    companyDb: env.SAP_COMPANY_DB,
    username: env.SAP_USERNAME,
    password: env.SAP_PASSWORD,
    timeoutMs: Number(env.SAP_TIMEOUT_MS || 60000),
  };
  if (
    ![config.baseUrl, config.companyDb, config.username, config.password].every(
      Boolean,
    )
  )
    throw new Error(
      "Configure SAP_BASE_URL, SAP_COMPANY_DB, SAP_USERNAME e SAP_PASSWORD na origem de configuração do aplicativo.",
    );
  if (!Number.isFinite(config.timeoutMs) || config.timeoutMs < 1000)
    throw new Error("SAP_TIMEOUT_MS inválido.");
  return config;
}
module.exports = { loadConfig };
