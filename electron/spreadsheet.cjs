const ExcelJS = require("exceljs");
const {
  HEADERS,
  TABLE_HEADERS,
  LABELS,
  parseRow,
  extraValues,
  FIELDS,
} = require("./domain.cjs");
async function readSpreadsheet(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("A planilha não possui abas.");
  if (ws.rowCount > 50001) throw new Error("Limite de 50.000 linhas.");
  if (
    ws.getRow(1).actualCellCount !== HEADERS.length ||
    !HEADERS.every(
      (h, i) => String(ws.getCell(1, i + 1).value ?? "").trim() === h,
    )
  )
    throw new Error(
      "Cabeçalho inválido. Baixe o novo modelo com 32 colunas e Código IBGE na coluna AC.",
    );
  const rows = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const cells = HEADERS.map((_, i) => r.getCell(i + 1).value);
    if (cells.every((v) => v == null || v === "")) return;
    const row = parseRow(cells, n);
    if (r.actualCellCount > HEADERS.length)
      Object.assign(row, {
        status: "invalid",
        message: "Há dados além das 32 colunas.",
      });
    rows.push(row);
  });
  if (!rows.length)
    throw new Error("Planilha vazia. Preencha a partir da linha 2.");
  return rows;
}
async function writeTemplate(file) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Lopes";
  const ws = wb.addWorksheet("Pedidos SAP", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ws.columns = HEADERS.map((header) => ({
    header,
    width: Math.min(46, Math.max(20, header.length + 3)),
  }));
  ws.getRow(1).height = 32;
  ws.getRow(1).eachCell((c, i) => {
    c.font = { name: "Lopes Sans", bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFEB194B" },
    };
    c.alignment = { vertical: "middle" };
    const [, key, type, required] = FIELDS[i - 1];
    c.note = (required ? "Obrigatório. " : "Opcional. ") + key;
  });
  FIELDS.forEach(([, key, type], i) => {
    ws.getColumn(i + 1).numFmt =
      type === "date"
        ? "dd/mm/yyyy"
        : type === "string" || type === "cep"
          ? "@"
          : type === "money"
            ? "#,##0.00"
            : "0.########";
  });
  ws.getCell("Q1").note =
    "Obrigatório. O mesmo valor será enviado em DocTotal e UnitPrice.";
  ws.getCell("S1").note = "Obrigatório. Alimenta Usage e MainUsage.";
  ws.getCell("AF1").note = "Opcional. Em branco assume N.";
  ws.getCell("AC1").note = "Opcional. Texto enviado em U_TX_OrigemIbge. Em branco envia null. Consulte os códigos IBGE no aplicativo.";
  ws.getCell("AA1").note =
    "Opcional. Oito dígitos, sem pontos ou háfen. Preserve zero inicial como texto; o payload envia number.";
  ws.autoFilter = "A1:AF1";
  await wb.xlsx.writeFile(file);
}
async function writeReport(file, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Resultado");
  ws.addRow([
    "Pedido",
    ...TABLE_HEADERS,
    "Retorno Service Layer",
    "DocEntry pedido",
    "Resposta SAP",
  ]);
  for (const r of rows)
    ws.addRow([
      r.orderDocNum ?? "",
      LABELS[r.status],
      ...r.display,
      ...extraValues(r),
      r.message,
      r.orderDocEntry ?? "",
      JSON.stringify(r.response ?? {}),
    ]);
  ws.columns.forEach((c) => (c.width = 24));
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  await wb.xlsx.writeFile(file);
}
module.exports = { readSpreadsheet, writeTemplate, writeReport };
