const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseRow,
  payload,
  taxFields,
  HEADERS,
  TABLE_HEADERS,
  recoverRows,
} = require("../electron/domain.cjs");
const { cells } = require("./fixtures.cjs");
const {
  createServiceLayer,
  SapError,
} = require("../electron/service-layer.cjs");
const { processBatch } = require("../electron/processor.cjs");
test("32 colunas, 41 na tela, tipos, campos duplicados e padrões", () => {
  const r = parseRow(cells(), 2);
  assert.equal(r.status, "pending", r.message);
  const p = payload(r.data, "19.246.027/0001-97");
  assert.equal(HEADERS.length, 32);
  assert.equal(TABLE_HEADERS.length, 41);
  assert.equal(HEADERS[28], "Código IBGE");
  assert.equal(p.U_TX_OrigemIbge, "3550308");
  assert.equal(HEADERS[0], "Código Do Cliente");
  assert.equal(p.DocTotal, p.DocumentLines[0].UnitPrice);
  assert.equal(p.DocumentLines[0].Usage, p.TaxExtension.MainUsage);
  assert.equal(p.DocumentsOwner, "12");
  assert.equal(p.U_UPP_ImovelExterior, "N");
  assert.equal(p.U_UPP_Cep, 1234567);
  assert.equal(p.DocumentLines[0].DistributeExpense, "tNO");
  assert.equal(p.Comments, "Pedido Criado Via API");
  assert.equal(p.U_UPP_StatusLopesNet, 4);
  assert.equal(p.TaxExtension.TaxId1, "Isento");
  assert.equal(p.TaxExtension.TaxId3, "");
  assert.equal(p.DocDate, "2026-11-27");
  assert(!Object.hasOwn(p, "ItemCode"));
  assert(!Object.hasOwn(p, "Usage"));
});
test("CPF e CNPJ exclusivos; ausentes ou malformatados falham", () => {
  assert.deepEqual(taxFields("123.456.789-00"), {
    TaxId0: "",
    TaxId1: "Isento",
    TaxId3: "",
    TaxId4: "123.456.789-00",
  });
  assert.equal(taxFields("19.246.027/0001-97").TaxId4, "");
  for (const x of [null, "", "12345678900", "abc", "123.456.789/00"])
    assert.throws(() => taxFields(x), /U_UPPTaxId/);
});
test("obrigatórios, fórmula, datas, CEP e números brasileiros", () => {
  for (const i of [0, 1, 2, 3, 4, 5, 7, 9, 10, 13, 14, 15, 16, 17, 18]) {
    const v = cells();
    v[i] = "";
    assert.equal(parseRow(v, 2).status, "invalid", String(i));
  }
  for (const [i, value] of [
    [1, "31/02/2026"],
    [26, "01234-567"],
    [15, 0],
    [16, -10],
    [16, "1.234"],
    [16, { formula: "1+2", result: 3 }],
  ]) {
    const v = cells();
    v[i] = value;
    assert.equal(parseRow(v, 2).status, "invalid");
  }
  const v = cells();
  v[16] = "1.234,56";
  assert.equal(parseRow(v, 2).data.DocTotal, 1234.56);
  v[1] = new Date("2026-11-27T00:00:00Z");
  assert.equal(parseRow(v, 2).status, "pending");
  v[1] = new Date("bad");
  assert.equal(parseRow(v, 2).status, "invalid");
});
test("recuperação marca envio incerto e consulta pendente", () => {
  const rows = [parseRow(cells(), 2), parseRow(cells(2), 3)];
  rows[0].status = "sending";
  rows[1].status = "lookup";
  recoverRows(rows);
  assert.equal(rows[0].status, "uncertain");
  assert.equal(rows[1].status, "pending");
  assert.throws(() => recoverRows([{ id: 1, display: [] }]), /inválido/);
});
test("rotas e chave OData escapada; payload só usa CPF/CNPJ consultado", async () => {
  const calls = [];
  const service = createServiceLayer(
    {
      baseUrl: "https://sap.test/b1s/v1/",
      companyDb: "TEST",
      username: "fixture",
      password: "fixture",
    },
    async (route, method, body) => {
      calls.push({ route, method, body });
      if (route === "Login") return { SessionId: "s" };
      if (route.startsWith("BusinessPartners"))
        return { U_UPPTaxId: "123.456.789-00" };
      if (route === "Orders") return { DocEntry: 500, DocNum: 100 };
    },
  );
  await service.login();
  const tax = await service.getTaxId("C'O/1");
  await service.createOrder(parseRow(cells(), 2).data, tax);
  await service.logout();
  assert.equal(calls[1].method, "GET");
  assert.equal(
    decodeURIComponent(calls[1].route),
    "BusinessPartners('C''O/1')?$select=U_UPPTaxId",
  );
  assert.equal(calls[2].route, "Orders");
  assert.equal(calls[2].body.TaxExtension.TaxId4, "123.456.789-00");
  assert.equal(calls.at(-1).route, "Logout");
  const missing = createServiceLayer(
    { baseUrl: "https://sap.test/" },
    async () => ({}),
  );
  await assert.rejects(missing.getTaxId("C"), /U_UPPTaxId/);
  await assert.rejects(
    missing.createOrder(parseRow(cells(), 2).data, tax),
    /DocEntry/,
  );
});
test("cinco chamadas simultâneas, cache por cliente, falhas isoladas, logout após todas", async () => {
  const rows = Array.from({ length: 13 }, (_, i) => parseRow(cells(i), i + 2));
  let active = 0,
    peak = 0,
    lookups = 0,
    done = 0,
    logouts = 0;
  const service = {
    login: async () => {},
    getTaxId: async () => {
      lookups++;
      return "123.456.789-00";
    },
    createOrder: async (data) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      done++;
      if (data.NumAtCard === "PV-3") throw new SapError("Item bloqueado", 400);
      return { DocEntry: done, DocNum: done + 100 };
    },
    logout: async () => {
      assert.equal(active, 0);
      assert.equal(done, 13);
      logouts++;
    },
  };
  const result = await processBatch({
    rows,
    service,
    emit: () => {},
    save: async () => {},
    concurrency: 10,
  });
  assert.equal(result.fatal, "");
  assert.equal(peak, 5);
  assert.equal(lookups, 1);
  assert.equal(logouts, 1);
  assert.equal(rows.filter((r) => r.status === "success").length, 12);
  assert.equal(rows[3].message, "Item bloqueado");
});
test("CPF ausente não cria pedido; timeout não reenvia; login falho mantém pendências", async () => {
  const rows = [parseRow(cells(), 2), parseRow(cells(2), 3)];
  rows[0].data.CardCode = "MISSING";
  let posts = 0,
    logout = 0;
  const service = {
    login: async () => {},
    getTaxId: async (c) => {
      if (c === "MISSING") throw new Error("U_UPPTaxId ausente");
      return "123.456.789-00";
    },
    createOrder: async () => {
      posts++;
      throw new SapError("Timeout", 0, true);
    },
    logout: async () => {
      logout++;
    },
  };
  await processBatch({ rows, service, emit: () => {}, save: async () => {} });
  assert.equal(posts, 1);
  assert.equal(rows[0].status, "error");
  assert.equal(rows[1].status, "uncertain");
  await processBatch({ rows, service, emit: () => {}, save: async () => {} });
  assert.equal(posts, 1);
  assert.equal(logout, 2);
  const next = [parseRow(cells(), 2)];
  service.login = async () => {
    throw new Error("Login negado");
  };
  const result = await processBatch({
    rows: next,
    service,
    emit: () => {},
    save: async () => {},
  });
  assert.equal(result.fatal, "Login negado");
  assert.equal(next[0].status, "pending");
});
