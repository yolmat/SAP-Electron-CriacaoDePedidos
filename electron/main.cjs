const { safeMessage } = require("./redact.cjs");
const { TABLE_HEADERS, extraValues, recoverRows } = require("./domain.cjs");
const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { createServiceLayer } = require("./service-layer.cjs");
const { loadConfig } = require("./config.cjs");
const {
  readSpreadsheet,
  writeTemplate,
  writeReport,
} = require("./spreadsheet.cjs");
const { processBatch } = require("./processor.cjs");
const { searchIbge } = require("./ibge.cjs");
const { writeIbgeCatalog } = require("./ibge-spreadsheet.cjs");
let win;
let rows = [],
  fileName = "",
  busy = false,
  connection = "unknown";
let notice = "";
let ledger;
let saveChain = Promise.resolve();
function state() {
  return {
    rows: rows.map((r) => ({ ...r, extra: extraValues(r) })),
    columns: TABLE_HEADERS,
    fileName,
    busy,
    connection,
    notice,
  };
}
function broadcast() {
  if (win && !win.isDestroyed()) win.webContents.send("update", state());
}
function save(batch) {
  const snapshot = JSON.stringify({ rows: batch, fileName });
  saveChain = saveChain
    .catch(() => {})
    .then(async () => {
      await fs.writeFile(`${ledger}.tmp`, snapshot, { mode: 0o600 });
      await fs.rename(`${ledger}.tmp`, ledger);
    });
  return saveChain;
}
function service() {
  return createServiceLayer(loadConfig(app));
}
async function exclusive(task) {
  if (busy) return { error: "Aguarde a operação em andamento." };
  busy = true;
  broadcast();
  try {
    return await task();
  } catch (e) {
    notice = safeMessage(e);
    return { error: safeMessage(e) };
  } finally {
    busy = false;
    broadcast();
  }
}
function handlers() {
  const trustedIbge = event => {
    if (!win || event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame)
      throw new Error("Origem da consulta IBGE inválida.");
  };
  ipcMain.handle("ibge:search", (event, filters) => {
    try {
      trustedIbge(event);
      return searchIbge(filters);
    } catch (error) {
      return { error: safeMessage(error) };
    }
  });
  ipcMain.handle("ibge:export", event => {
    try { trustedIbge(event); }
    catch (error) { return { error: safeMessage(error) }; }
    return exclusive(async () => {
      const result = await dialog.showSaveDialog(win, {
        defaultPath: "Lopes_Codigos_IBGE.xlsx",
        filters: [{ name: "Excel", extensions: ["xlsx"] }],
      });
      if (!result.canceled) await writeIbgeCatalog(result.filePath);
      return { canceled: result.canceled };
    });
  });
  ipcMain.handle("state", () => state());
  ipcMain.handle("ping", () =>
    exclusive(async () => {
      connection = "checking";
      broadcast();
      try {
        await service().ping();
        connection = "online";
        return { connected: true };
      } catch (e) {
        connection = "offline";
        throw e;
      }
    }),
  );
  ipcMain.handle("import", () =>
    exclusive(async () => {
      const result = await dialog.showOpenDialog(win, {
        title: "Anexar planilha de pedidos",
        properties: ["openFile"],
        filters: [{ name: "Planilha Excel", extensions: ["xlsx"] }],
      });
      if (result.canceled) return { canceled: true };
      if (
        rows.some((r) => ["pending", "error", "uncertain"].includes(r.status))
      ) {
        const answer = await dialog.showMessageBox(win, {
          type: "question",
          title: "Substituir lote",
          message:
            "Substituir o lote atual? Exporte o resultado antes de substituir se precisar guardar o histórico.",
          buttons: ["Voltar", "Substituir"],
          defaultId: 0,
          cancelId: 0,
        });
        if (answer.response !== 1) return { canceled: true };
      }
      const stat = await fs.stat(result.filePaths[0]);
      if (stat.size > 20 * 1024 * 1024)
        throw new Error("A planilha deve ter até 20 MB.");
      const next = await readSpreadsheet(result.filePaths[0]);
      rows = next;
      fileName = path.basename(result.filePaths[0]);
      notice = "";
      await save(rows);
      return { ok: true };
    }),
  );
  ipcMain.handle("template", () =>
    exclusive(async () => {
      const result = await dialog.showSaveDialog(win, {
        defaultPath: "Lopes_Planilha_Pedidos.xlsx",
        filters: [{ name: "Excel", extensions: ["xlsx"] }],
      });
      if (!result.canceled) await writeTemplate(result.filePath);
      return { canceled: result.canceled };
    }),
  );
  ipcMain.handle("report", () =>
    exclusive(async () => {
      const result = await dialog.showSaveDialog(win, {
        defaultPath: "Lopes_Resultado_Pedidos.xlsx",
        filters: [{ name: "Excel", extensions: ["xlsx"] }],
      });
      if (!result.canceled) await writeReport(result.filePath, rows);
      return { canceled: result.canceled };
    }),
  );
  ipcMain.handle("process", () =>
    exclusive(async () => {
      if (!rows.some((r) => r.status === "pending"))
        throw new Error("Não há linhas pendentes para envio.");
      if (rows.some((r) => r.status === "invalid"))
        throw new Error(
          "Corrija as linhas inválidas e anexe a planilha novamente.",
        );
      const config = loadConfig(app);
      const confirmation = await dialog.showMessageBox(win, {
        type: "question",
        title: "Criar pedidos ao SAP",
        message: `Enviar ${rows.filter((r) => r.status === "pending").length} pedidos para ${config.companyDb}?`,
        detail: "O envio gera pedidos de venda no SAP Business One.",
        buttons: ["Voltar", "Enviar ao SAP"],
        defaultId: 0,
        cancelId: 0,
      });
      if (confirmation.response !== 1) return { canceled: true };
      notice = "";
      connection = "checking";
      broadcast();
      const result = await processBatch({
        rows,
        service: createServiceLayer(config),
        emit: () => {
          connection = "online";
          broadcast();
        },
        save,
      });
      if (result.fatal) connection = "offline";
      notice = [result.fatal, result.logoutWarning].filter(Boolean).join(" · ");
      await save(rows);
      return result;
    }),
  );
}
async function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#F5F5F5",
    icon: path.join(__dirname, "../assets/Icon-Lopes.png"),
    title: "Lopes · Criação de pedidos",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("close", (e) => {
    if (busy) {
      e.preventDefault();
      dialog.showMessageBox(win, {
        message: "Aguarde a operação terminar antes de fechar o aplicativo.",
      });
    }
  });
  await win.loadFile(path.join(__dirname, "../src/index.html"));
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(async () => {
    try {
      loadConfig(app);
    } catch (error) {
      await dialog.showMessageBox({
        type: "error",
        title: "Configuração do aplicativo",
        message: safeMessage(error),
      });
      app.quit();
      return;
    }
    ledger = path.join(app.getPath("userData"), "last-batch.json");
    try {
      const last = JSON.parse(await fs.readFile(ledger, "utf8"));
      rows = recoverRows(last.rows);
      fileName = typeof last.fileName === "string" ? last.fileName : "";
      if (rows.length)
        notice =
          "Último lote recuperado. Confira os resultados antes de continuar.";
    } catch (e) {
      rows = [];
      fileName = "";
      if (e.code !== "ENOENT")
        notice =
          "Não foi possível recuperar o último lote. Confira os pedidos no SAP antes de reimportar.";
    }
    handlers();
    await createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on("window-all-closed", () => app.quit());
}
