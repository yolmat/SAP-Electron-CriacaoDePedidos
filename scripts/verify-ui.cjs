const { _electron: electron } = require("@playwright/test");
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { HEADERS } = require("../electron/domain.cjs");
const { cells } = require("../tests/fixtures.cjs");
(async () => {
  const artifacts = path.resolve("artifacts");
  await fs.mkdir(artifacts, { recursive: true });
  const file = path.join(artifacts, "ui-orders.xlsx");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Pedidos");
  ws.addRow(HEADERS);
  for (let n = 1; n <= 12; n++) {
    const values = cells(n);
    values[0] =
      n === 4 ? "CMISSING" : n === 5 ? "CINVALID" : n % 2 ? "CCPF" : "CCNPJ";
    values[28] = n % 2 ? "3550308" : "";
    ws.addRow(values);
  }
  await wb.xlsx.writeFile(file);
  const invalid = path.join(artifacts, "ui-invalid.xlsx");
  const bad = new ExcelJS.Workbook();
  const bs = bad.addWorksheet("Pedidos");
  bs.addRow(HEADERS);
  const b = cells();
  b[26] = "01234-567";
  bs.addRow(b);
  await bad.xlsx.writeFile(invalid);
  const env = {
    ...process.env,
    SAP_BASE_URL: "https://sap.test/b1s/v1/",
    SAP_COMPANY_DB: "TEST_UI",
    SAP_USERNAME: "fixture",
    SAP_PASSWORD: "fixture",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const packaged = process.argv.includes("--packaged");
  const output =
    process.argv.find((arg) => arg.startsWith("--output="))?.slice(9) ||
    "dist/secure/all";
  const app = await electron.launch({
    executablePath: packaged
      ? path.resolve(output, "win-unpacked/Lopes Pedidos SAP.exe")
      : undefined,
    args: [
      ...(packaged ? [] : ["."]),
      "--user-data-dir=" + path.join(artifacts, "ui-profile-" + Date.now()),
    ],
    env,
  });
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.waitForSelector("h1");
    assert.deepEqual(
      await app.evaluate(() =>
        Object.keys(process.env).filter((key) => key.startsWith("SAP_")),
      ),
      [],
    );
    assert.equal(
      await page.evaluate(() => typeof window.process?.versions),
      "undefined",
    );
    assert.equal(await page.evaluate(() => typeof window.require), "undefined");
    assert(
      !(await page.evaluate(() => Object.keys(window.lopes))).some((key) =>
        /env|config|password|secret/i.test(key),
      ),
    );
    await app.evaluate(
      ({ dialog }, files) => {
        const { EventEmitter } = process.getBuiltinModule("node:events");
        const https = process.getBuiltinModule("node:https");
        global.calls = [];
        global.importFile = files.file;
        https.request = (url, options, callback) => {
          const req = new EventEmitter();
          req.setTimeout = () => {};
          req.destroy = () => {};
          req.end = (content) => {
            const parsed = new URL(url);
            const route = decodeURIComponent(parsed.pathname.split("/").pop());
            const body = content ? JSON.parse(content) : null;
            global.calls.push({
              route,
              method: options.method,
              body,
              cookie: options.headers.Cookie,
            });
            setTimeout(() => {
              const res = new EventEmitter();
              res.statusCode = 200;
              res.headers = {};
              res.setEncoding = () => {};
              res.destroy = (e) => res.emit("error", e);
              let data;
              if (route === "Login") {
                data = { SessionId: "fixture-session" };
                res.headers = {
                  "set-cookie": [
                    "B1SESSION=fixture-session; HttpOnly",
                    "ROUTEID=.node1; Path=/",
                  ],
                };
              } else if (route === "Logout") res.statusCode = 204;
              else if (route.startsWith("BusinessPartners")) {
                data = {
                  U_UPPTaxId: route.includes("CMISSING")
                    ? null
                    : route.includes("CINVALID")
                      ? "invalid"
                      : route.includes("CCNPJ")
                        ? "19.246.027/0001-97"
                        : "123.456.789-00",
                };
                res.headers = { "set-cookie": ["ROUTEID=.node2; Path=/"] };
              } else if (route === "Orders") {
                if (body.NumAtCard === "PV-3") {
                  res.statusCode = 400;
                  data = {
                    error: {
                      code: -10,
                      message: { value: "Item bloqueado para venda." },
                    },
                  };
                } else {
                  res.statusCode = 201;
                  data = {
                    DocEntry: 1000 + Number(body.NumAtCard.slice(3)),
                    DocNum: 2000 + Number(body.NumAtCard.slice(3)),
                  };
                }
              }
              callback(res);
              res.emit("data", data ? JSON.stringify(data) : "");
              res.emit("end");
            }, 80);
          };
          return req;
        };
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [global.importFile],
        });
        dialog.showMessageBox = async () => ({ response: 1 });
        dialog.showSaveDialog = async (_, options) => ({
          canceled: false,
          filePath: options.defaultPath.includes("Codigos_IBGE") ? files.ibge : options.defaultPath.includes("Resultado") ? files.report : files.template,
        });
      },
      { file, report: path.join(artifacts, "ui-report.xlsx"), ibge: path.join(artifacts, "ui-ibge.xlsx"), template: path.join(artifacts, "ui-template.xlsx") },
    );
    assert(await page.locator("#process").isDisabled());
    await page.locator("#ibge-open").click();
    await page.waitForFunction(() => document.querySelector("#ibge-results").getAttribute("aria-busy") === "false" && document.querySelectorAll("#ibge-body tr").length === 50);
    assert.equal(await page.locator("#ibge-dialog").evaluate(el => el.open), true);
    assert.equal(await page.locator("#ibge-name").evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator("#ibge-status").textContent(), "5.578 de 5.578 registros");
    await page.locator("#ibge-next").click();
    await page.waitForFunction(() => document.querySelector("#ibge-page-label").textContent === "51–100");
    assert(await page.locator("#ibge-previous").isEnabled());
    await page.locator("#ibge-state").selectOption("SP");
    await page.locator("#ibge-name").fill("sao paulo");
    await page.locator("#ibge-code").fill("3550308");
    await page.waitForFunction(() => document.querySelectorAll("#ibge-body tr").length === 1 && document.querySelector("#ibge-body").textContent.includes("3550308"));
    assert.match(await page.locator("#ibge-body").textContent(), /São Paulo/);
    await page.screenshot({path:path.join(artifacts,"ibge-consulta.png"),fullPage:true});
    await page.locator("#ibge-name").fill("cidade inexistente xyz");
    await page.locator("#ibge-empty").waitFor({state:"visible"});
    assert(await page.locator("#ibge-next").isDisabled());
    await page.locator("#ibge-clear").click();
    await page.waitForFunction(() => document.querySelectorAll("#ibge-body tr").length === 50);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#ibge-dialog").evaluate(el => el.open), false);
    assert.equal(await page.locator("#ibge-open").evaluate(el => el === document.activeElement), true);
    assert.equal((await app.evaluate(() => global.calls)).length, 0);
    await page.locator("#ibge-download").click();
    await page.waitForFunction(() => !document.querySelector("#ibge-download").disabled);
    const catalog = new ExcelJS.Workbook();
    await catalog.xlsx.readFile(path.join(artifacts,"ui-ibge.xlsx"));
    assert.equal(catalog.worksheets[0].rowCount, 5579);
    assert.deepEqual(catalog.worksheets[0].getRow(1).values.slice(1), ["Estado","Nome da cidade","Codigo do IBGE"]);
    assert.equal(typeof catalog.worksheets[0].getCell("C2").value, "string");
    await page.locator("#template").click();
    await page.waitForFunction(() => !document.querySelector("#template").disabled);
    const model = new ExcelJS.Workbook();
    await model.xlsx.readFile(path.join(artifacts,"ui-template.xlsx"));
    assert.equal(model.worksheets[0].getRow(1).actualCellCount, 32);
    assert.equal(model.worksheets[0].getCell("AC1").value, "Código IBGE");
    await page.locator("#connection").click();
    await page.getByText("SAP conectado", { exact: true }).waitFor();
    await page.screenshot({
      path: path.join(artifacts, "01-empty.png"),
      fullPage: true,
    });
    await page.locator("#import").click();
    await page.waitForFunction(
      () => document.querySelectorAll("#table-body tr").length === 12,
    );
    assert.equal(await page.locator("#table-head th").count(), 41);
    assert.equal(
      await page.locator("#table-body tr:first-child td").count(),
      41,
    );
    assert(await page.locator("#process").isEnabled());
    assert(
      await page
        .locator(".table-scroll")
        .evaluate((e) => e.scrollWidth > e.clientWidth),
    );
    await page.screenshot({
      path: path.join(artifacts, "02-imported.png"),
      fullPage: true,
    });
    await page.locator("#process").click();
    await page.waitForFunction(
      () =>
        document.getElementById("count-success").textContent === "9" &&
        !document.getElementById("import").disabled,
    );
    assert.equal(await page.locator("#count-issues").textContent(), "3");
    assert.match(
      await page.locator("#table-body").textContent(),
      /Item bloqueado/,
    );
    assert.match(await page.locator("#table-body").textContent(), /U_UPPTaxId/);
    assert(await page.locator("#process").isDisabled());
    const calls = await app.evaluate(() => global.calls);
    assert.equal(calls.filter((c) => c.route === "Orders").length, 10);
    assert.equal(
      calls.filter((c) => c.route.startsWith("BusinessPartners")).length,
      4,
    );
    assert.equal(calls.at(-1).route, "Logout");
    for (const c of calls.filter((c) => c.route === "Orders")) {
      assert(Object.hasOwn(c.body, "U_TX_OrigemIbge"));
      assert.equal(c.body.U_TX_OrigemIbge, Number(c.body.NumAtCard.slice(3)) % 2 ? "3550308" : null);
      assert.equal(c.body.DocTotal, c.body.DocumentLines[0].UnitPrice);
      assert.equal(c.body.DocumentLines[0].DistributeExpense, "tNO");
      assert.match(c.cookie, /B1SESSION=fixture-session/);
      assert.match(c.cookie, /ROUTEID=/);
      if (c.body.CardCode === "CCNPJ") {
        assert.equal(c.body.TaxExtension.TaxId4, "");
        assert.equal(c.body.TaxExtension.TaxId0, "19.246.027/0001-97");
      } else {
        assert.equal(c.body.TaxExtension.TaxId0, "");
        assert.equal(c.body.TaxExtension.TaxId4, "123.456.789-00");
      }
    }
    await page.screenshot({
      path: path.join(artifacts, "03-completed.png"),
      fullPage: true,
    });
    assert(
      await page
        .locator(".table-scroll")
        .evaluate((e) => e.scrollHeight > e.clientHeight),
    );
    await page.locator(".table-scroll").evaluate((e) => {
      e.scrollLeft = e.scrollWidth;
      e.scrollTop = e.scrollHeight;
    });
    await page.screenshot({
      path: path.join(artifacts, "04-scrolled.png"),
      fullPage: true,
    });
    await page.locator('[data-filter="issues"]').click();
    assert.equal(await page.locator("#table-body tr").count(), 3);
    await page.locator("#report").click();
    await page.waitForFunction(
      () => !document.getElementById("import").disabled,
    );
    const report = new ExcelJS.Workbook();
    await report.xlsx.readFile(path.join(artifacts, "ui-report.xlsx"));
    assert.equal(report.worksheets[0].rowCount, 13);
    assert.equal(report.worksheets[0].getCell("A1").value, "Pedido");
    assert.equal(report.worksheets[0].getCell("A2").value, 2001);
    assert.equal(report.worksheets[0].getCell("A4").value ?? "", "");
    await app.evaluate((_, invalid) => {
      global.importFile = invalid;
    }, invalid);
    await page.locator("#import").click();
    await page.waitForFunction(
      () =>
        document.getElementById("count-all").textContent === "1" &&
        !document.getElementById("import").disabled,
    );
    assert(await page.locator("#process").isDisabled());
    assert.match(await page.locator("#table-body").textContent(), /Cep/);
    assert.deepEqual(errors, []);
    console.log(
      "Electron validado: catálogo IBGE completo, consulta por três campos, paginação, Escape e foco, 32 colunas Excel, 41 na tela, IBGE string/null no payload, rolagem vertical/horizontal, 9 pedidos criados, 3 falhas, CPF/CNPJ, cookies, filtros, exportação, bloqueio de dados inválidos e logout. SAP simulado.",
    );
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
