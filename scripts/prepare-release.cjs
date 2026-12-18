const fs = require("node:fs/promises");
const path = require("node:path");
const { writeTemplate } = require("../electron/spreadsheet.cjs");
const { writeIbgeCatalog } = require("../electron/ibge-spreadsheet.cjs");
async function prepareRelease(destination) {
  await fs.mkdir(destination, { recursive: true });
  await fs.copyFile("README.md", path.join(destination, "LEIA-ME.md"));
  await writeTemplate(path.join(destination, "Lopes_Planilha_Pedidos.xlsx"));
  await writeIbgeCatalog(path.join(destination, "Lopes_Codigos_IBGE.xlsx"));
}
module.exports = { prepareRelease };
if (require.main === module) {
  console.error("Use npm run build para gerar uma distribuição protegida.");
  process.exitCode = 1;
}
