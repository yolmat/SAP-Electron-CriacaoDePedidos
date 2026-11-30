const { safeMessage } = require("./redact.cjs");
async function processBatch({ rows, service, emit, save, concurrency = 5 }) {
  let loggedIn = false;
  let fatal = "";
  let logoutWarning = "";
  const patch = (r, update) => {
    Object.assign(r, update);
    emit({ ...r });
  };
  try {
    await service.login();
    loggedIn = true;
    const queue = rows.filter((r) => r.status === "pending");
    let cursor = 0;
    const cache = new Map();
    async function worker() {
      while (cursor < queue.length) {
        const row = queue[cursor++];
        let posting = false;
        try {
          patch(row, { status: "lookup", message: "Consultando CPF/CNPJ…" });
          const key = row.data.CardCode;
          if (!cache.has(key))
            cache.set(key, service.getTaxId(row.data.CardCode));
          const taxId = await cache.get(key);
          patch(row, {
            taxId,
            status: "sending",
            message: "Enviando ao SAP…",
          });
          await save(rows); // Persistir intenção antes do POST, para recuperar operações interrompidas.
          posting = true;
          const result = await service.createOrder(row.data, taxId);
          patch(row, {
            status: "success",
            message: "Pedido criado",
            orderDocEntry: result?.DocEntry,
            orderDocNum: result?.DocNum,
            response: result,
          });
        } catch (error) {
          const uncertain =
            posting &&
            (error.uncertain || !(error.status >= 400 && error.status < 500));
          patch(row, {
            status: uncertain ? "uncertain" : "error",
            message: uncertain
              ? `Conferir no SAP antes de reenviar: ${safeMessage(error)}`
              : safeMessage(error),
          });
        }
        await save(rows);
      }
    }
    await Promise.allSettled(
      Array.from(
        { length: Math.min(5, Math.max(1, concurrency), queue.length) },
        worker,
      ),
    ).then((results) => {
      const rejected = results.find((r) => r.status === "rejected");
      if (rejected) throw rejected.reason;
    });
  } catch (error) {
    fatal = safeMessage(error);
  } finally {
    if (loggedIn) {
      try {
        await service.logout();
      } catch (error) {
        logoutWarning = `Falha no logout: ${safeMessage(error)}`;
      }
    }
  }
  return { fatal, logoutWarning };
}
module.exports = { processBatch };
