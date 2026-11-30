const fs = require("node:fs");
const dotenv = require("dotenv");
const { createServiceLayer } = require("../electron/service-layer.cjs");
const env = { ...dotenv.parse(fs.readFileSync(".env")), ...process.env };
const service = createServiceLayer({
  baseUrl: env.SAP_BASE_URL,
  companyDb: env.SAP_COMPANY_DB,
  username: env.SAP_USERNAME,
  password: env.SAP_PASSWORD,
  timeoutMs: 20000,
});
service
  .ping()
  .then(() =>
    console.log(
      "SAP: Login e Logout concluídos na base de testes. Nenhum recebimento enviado.",
    ),
  )
  .catch((e) => {
    console.error(`SAP: ${e.message}`);
    process.exitCode = 1;
  });
