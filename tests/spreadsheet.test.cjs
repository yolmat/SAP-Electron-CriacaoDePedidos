const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const ExcelJS = require("exceljs");
const { cells } = require("./fixtures.cjs");
const { HEADERS } = require("../electron/domain.cjs");
const {
  readSpreadsheet,
  writeTemplate,
  writeReport,
} = require("../electron/spreadsheet.cjs");
test("modelo 32 colunas, leitura, validação e exportação", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lopes-orders-"));
  const file = path.join(dir, "modelo.xlsx");
  try {
    await writeTemplate(file);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    const ws = wb.worksheets[0];
    assert.equal(ws.getRow(1).actualCellCount, 32);
    assert.equal(ws.getCell("AB1").value, "Cidade");
    assert.equal(ws.getCell("AC1").value, "Código IBGE");
    assert.equal(ws.getCell("AD1").value, "Endereço Postal");
    assert.equal(ws.getCell("AF1").value, "Imóvel Externo");
    assert.equal(ws.getColumn(29).numFmt, "@");
    assert.match(ws.getCell("AC1").note, /null/);
    assert.equal(ws.autoFilter, "A1:AF1");
    assert.equal(ws.getCell("A1").value, HEADERS[0]);
    await assert.rejects(readSpreadsheet(file), /vazia/);
    ws.addRow(cells());
    await wb.xlsx.writeFile(file);
    const rows = await readSpreadsheet(file);
    assert.equal(rows[0].status, "pending");
    assert.equal(rows[0].data.DocTotal, 1250.5);
    assert.equal(rows[0].display[26], "01234567");
    assert.equal(rows[0].data.U_TX_OrigemIbge, "3550308");
    const created = {
      ...rows[0],
      status: "success",
      message: "Pedido criado",
      orderDocNum: 2001,
      orderDocEntry: 1001,
    };
    const failed = { ...rows[0], status: "error", message: "Item bloqueado" };
    await writeReport(path.join(dir, "relatorio.xlsx"), [
      created,
      ...rows,
      failed,
    ]);
    const report = new ExcelJS.Workbook();
    await report.xlsx.readFile(path.join(dir, "relatorio.xlsx"));
    const result = report.worksheets[0];
    assert.equal(result.getCell("A1").value, "Pedido");
    assert.equal(result.getCell("A2").value, 2001);
    assert.equal(result.getCell("B2").value, "Pedido criado");
    assert.equal(result.getCell("C2").value, rows[0].display[0]);
    assert.equal(result.getCell("A3").value ?? "", "");
    assert.equal(result.getCell("B3").value, "Sem envio");
    assert.equal(result.getCell("A4").value ?? "", "");
    assert.equal(result.getCell("B4").value, "Não criado");
    assert.equal(result.getCell("AR2").value, 1001);
    assert.equal(result.getCell("AE2").value, "3550308");
    assert.equal(report.worksheets[0].getRow(1).actualCellCount, 45);
    ws.getCell("A1").value = "Errado";
    await wb.xlsx.writeFile(file);
    await assert.rejects(readSpreadsheet(file), /Cabeçalho/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
