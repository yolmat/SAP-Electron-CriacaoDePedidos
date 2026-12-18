const ExcelJS = require("exceljs");
const { CATALOG_HEADERS, getCatalog } = require("./ibge.cjs");

async function writeIbgeCatalog(file) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Lopes";
  wb.title = "Códigos IBGE";
  const ws = wb.addWorksheet("Códigos IBGE", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ws.columns = CATALOG_HEADERS.map((header, i) => ({
    header,
    width: [14, 48, 24][i],
    style: {
      font: { name: "Lopes Sans", size: 11, color: { argb: "FF000000" } },
      numFmt: "@",
    },
  }));
  for (const row of getCatalog()) ws.addRow([row.State, row.Name, row.IbgeCode]);
  ws.getRow(1).height = 32;
  ws.getRow(1).eachCell(cell => {
    cell.font = { name: "Lopes Sans", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEB194B" } };
    cell.alignment = { vertical: "middle" };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: ws.rowCount, column: 3 } };
  await wb.xlsx.writeFile(file);
}

module.exports = { writeIbgeCatalog };
