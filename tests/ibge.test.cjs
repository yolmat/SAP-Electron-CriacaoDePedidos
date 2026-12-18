const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const ExcelJS = require("exceljs");
const { getCatalog, extractRecords, searchIbge } = require("../electron/ibge.cjs");
const { writeIbgeCatalog } = require("../electron/ibge-spreadsheet.cjs");
const { parseRow, payload, recoverRows, HEADERS } = require("../electron/domain.cjs");
const { readSpreadsheet } = require("../electron/spreadsheet.cjs");
const { cells } = require("./fixtures.cjs");

test("catálogo preserva todos os registros e duplicados do JSON, incluindo listas aninhadas", () => {
  const source = require("../assets/CodIBGE.json").value.flat(Infinity);
  assert.equal(getCatalog().length, source.length);
  assert.equal(getCatalog().length, 5578);
  assert.deepEqual(getCatalog(), source.map(row => ({ State: row.State, Name: row.Name, IbgeCode: row.IbgeCode })));
  assert.equal(searchIbge({ state: "EX" }).filtered, 4);
  assert.equal(getCatalog().filter(row => row.IbgeCode === null).length, 6);
  assert.equal(searchIbge({ state: "PR", name: "Vila Alta" }).rows[0].IbgeCode, null);
  const record = { States: "SP", Name: "Cidade teste", IbgeCode: "0000123" };
  assert.deepEqual(extractRecords({ value: [[record, [record]]] }), [
    { State: "SP", Name: "Cidade teste", IbgeCode: "0000123" },
    { State: "SP", Name: "Cidade teste", IbgeCode: "0000123" },
  ]);
  assert.throws(() => extractRecords({ value: [] }), /vazia/);
  assert.throws(() => extractRecords({ value: [{ State: "SP", Name: "Teste", IbgeCode: 123 }] }), /inválido/);
});

test("consulta combina estado, cidade sem acento/caixa e fragmento do código", () => {
  const result = searchIbge({ state: "sp", name: "SAO PAULO", code: "3550308" });
  assert.equal(result.filtered, 1);
  assert.deepEqual(result.rows[0], { State: "SP", Name: "São Paulo", IbgeCode: "3550308" });
  assert.equal(searchIbge({ state: "AC", name: "brasileia" }).rows[0].Name, "Brasiléia");
  assert(searchIbge({ code: "355" }).filtered > 1);
  assert.equal(searchIbge({ name: "nenhuma-cidade-xyz" }).filtered, 0);
});

test("consulta limita respostas, pagina resultados e recusa filtros inválidos", () => {
  const first = searchIbge();
  assert.equal(first.rows.length, 50);
  assert.notDeepEqual(searchIbge({ page: 1 }).rows, first.rows);
  const last = searchIbge({ page: 9999 });
  assert.equal(last.page, Math.ceil(last.filtered / 50) - 1);
  assert(last.rows.length <= 50);
  for (const input of [null, [], { name: 1 }, { name: "x".repeat(201) }, { page: -1 }, { page: "0" }, { pageSize: 5578 }])
    assert.throws(() => searchIbge(input), /inválid|filtros/i);
});

test("Código IBGE é string ou null no cabeçalho do payload", () => {
  for (const value of [undefined, null, "", "   "]) {
    const values = cells();
    values[28] = value;
    const row = parseRow(values, 2);
    assert.equal(row.status, "pending", row.message);
    assert.equal(row.data.U_TX_OrigemIbge, null);
    assert.equal(payload(row.data, "123.456.789-00").U_TX_OrigemIbge, null);
  }
  for (const value of ["3550308", "0000123", 3550308]) {
    const values = cells();
    values[28] = value;
    const row = parseRow(values, 2);
    assert.equal(row.status, "pending", row.message);
    const body = payload(row.data, "123.456.789-00");
    assert.equal(body.U_TX_OrigemIbge, String(value));
    assert.equal(typeof body.U_TX_OrigemIbge, "string");
    assert(!Object.hasOwn(body.DocumentLines[0], "U_TX_OrigemIbge"));
  }
  const data = parseRow(cells(), 2).data;
  delete data.U_TX_OrigemIbge;
  assert.equal(payload(data, "123.456.789-00").U_TX_OrigemIbge, null);
  const formula = cells();
  formula[28] = { formula: "1+1", result: 2 };
  assert.equal(parseRow(formula, 2).status, "invalid");
});

test("histórico de 31 colunas insere IBGE vazio sem deslocar endereço ou repetir envio", () => {
  const legacy = status => {
    const values = cells();
    values[29] = "CAIXA123";
    values[30] = "SP";
    values[31] = "N";
    const row = parseRow(values, 2);
    row.display.splice(28, 1);
    delete row.data.U_TX_OrigemIbge;
    return Object.assign(row, { status, orderDocNum: 2001 });
  };
  const rows = recoverRows([legacy("pending"), legacy("success"), legacy("sending")]);
  for (const row of rows) {
    assert.equal(row.display.length, 32);
    assert.equal(row.display[28], "");
    assert.equal(row.display[29], "CAIXA123");
    assert.equal(row.data.U_TX_OrigemIbge, null);
    assert.equal(row.data.U_UPP_EndPostal, "CAIXA123");
    assert.equal(row.data.U_UPP_EstadoProvinciaRegiao, "SP");
    assert.equal(row.data.U_UPP_ImovelExterior, "N");
  }
  assert.equal(rows[0].status, "pending");
  assert.equal(rows[1].status, "success");
  assert.equal(rows[1].orderDocNum, 2001);
  assert.equal(rows[2].status, "uncertain");
});

test("Excel IBGE tem três colunas, todos os dados textuais e cabeçalho Lopes; modelo antigo é rejeitado", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lopes-ibge-"));
  try {
    const file = path.join(dir, "ibge.xlsx");
    await writeIbgeCatalog(file);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    const ws = wb.worksheets[0];
    assert.deepEqual(ws.getRow(1).values.slice(1), ["Estado", "Nome da cidade", "Codigo do IBGE"]);
    assert.equal(ws.rowCount, getCatalog().length + 1);
    assert.equal(ws.getRow(1).actualCellCount, 3);
    assert.equal(ws.getCell("A1").font.name, "Lopes Sans");
    assert.equal(ws.getCell("A1").fill.fgColor.argb, "FFEB194B");
    getCatalog().forEach((row, i) => {
      assert.deepEqual([1, 2, 3].map(col => ws.getCell(i + 2, col).value), [row.State, row.Name, row.IbgeCode]);
      if (row.IbgeCode !== null) assert.equal(typeof ws.getCell(i + 2, 3).value, "string");
    });
    const old = new ExcelJS.Workbook(), sheet = old.addWorksheet("Antiga");
    sheet.addRow(HEADERS.filter((_, i) => i !== 28));
    sheet.addRow(cells().filter((_, i) => i !== 28));
    await old.xlsx.writeFile(file);
    await assert.rejects(readSpreadsheet(file), /32 colunas.*Código IBGE/);
  } finally {
    if (!path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(dir).startsWith("lopes-ibge-")) throw new Error("Destino inválido");
    await fs.rm(dir, { recursive: true, force: true });
  }
});
