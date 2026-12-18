import {
  escape,
  metricsHtml,
  summary,
  rowHtml,
  pending,
  issues,
} from "./components.js";
import { initIbgeDialog } from "./ibge-dialog.js";
const api = window.lopes;
const $ = (id) => document.getElementById(id);
let current = {
  rows: [],
  busy: false,
  connection: "unknown",
  fileName: "",
  notice: "",
};
let filter = "all",
  query = "",
  page = 0,
  localNotice = "";
const size = 100;
function render() {
  const { rows, busy, connection, notice, fileName } = current;
  const s = summary(rows);
  if (current.columns)
    $("table-head").innerHTML = current.columns
      .map((h) => `<th>${escape(h)}</th>`)
      .join("");
  $("metrics").innerHTML = metricsHtml(s);
  $("file-name").textContent = fileName || "Nenhuma planilha anexada";
  $("file-meta").textContent = fileName
    ? `${s.total.toLocaleString("pt-BR")} linhas lidas`
    : ".xlsx · até 20 MB";
  $("batch-state").textContent = busy
    ? "Operação em andamento…"
    : !rows.length
      ? "Aguardando importação"
      : s.error
        ? "Atenção às pendências"
        : s.pending
          ? "Leitura concluída"
          : "Processamento concluído";
  $("process").disabled =
    busy ||
    !rows.some((r) => r.status === "pending") ||
    rows.some((r) => r.status === "invalid");
  ["import", "empty-import", "template", "connection", "ibge-download"].forEach((id) => {
    $(id).disabled = busy;
  });
  $("report").disabled = busy || !rows.length;
  $("connection").className = `connection ${connection}`;
  $("connection-label").textContent = {
    unknown: "Verificar conexão",
    online: "SAP conectado",
    offline: "SAP indisponível",
    checking: "Conectando ao SAP…",
  }[connection];
  const percent = s.total ? ((s.success + s.error) / s.total) * 100 : 0;
  $("progress").setAttribute("aria-valuenow", Math.round(percent));
  $("progress-success").style.width =
    `${s.total ? (s.success / s.total) * 100 : 0}%`;
  $("progress-error").style.width =
    `${s.total ? (s.error / s.total) * 100 : 0}%`;
  $("progress-number").textContent =
    `${s.success + s.error} de ${s.total} documentos`;
  $("row-count").textContent = s.total;
  for (const [k, v] of Object.entries({
    all: s.total,
    pending: s.pending,
    success: s.success,
    issues: s.error,
  }))
    $(`count-${k}`).textContent = v;
  const filtered = rows.filter(
    (r) =>
      (filter === "all" ||
        (filter === "pending"
          ? pending(r)
          : filter === "issues"
            ? issues(r)
            : r.status === "success")) &&
      (!query ||
        r.display.join(" ").toLocaleLowerCase("pt-BR").includes(query)),
  );
  page = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1));
  $("table-body").innerHTML = filtered
    .slice(page * size, (page + 1) * size)
    .map(rowHtml)
    .join("");
  $("empty").hidden = !!rows.length;
  $("no-results").hidden = !rows.length || !!filtered.length;
  $("pagination").hidden = filtered.length <= size;
  $("page-label").textContent =
    `${page * size + 1}–${Math.min((page + 1) * size, filtered.length)} de ${filtered.length} documentos`;
  $("previous").disabled = page === 0;
  $("next").disabled = (page + 1) * size >= filtered.length;
  const outcome =
    rows.length && s.pending === 0 && s.error
      ? `${s.error} documento(s) não criado(s). Confira o retorno em cada linha e exporte o resultado.`
      : "";
  const msg = [localNotice, notice, outcome].filter(Boolean).join(" ");
  $("notice").textContent = msg;
  $("notice").hidden = !msg;
}
async function action(method) {
  localNotice = "";
  try {
    const result = await api[method]();
    if (result?.error) localNotice = result.error;
  } catch (error) {
    localNotice = error.message;
  }
  current = await api.getState();
  render();
}
for (const [id, method] of Object.entries({
  connection: "ping",
  template: "downloadTemplate",
  "ibge-download": "downloadIbge",
  import: "importSheet",
  "empty-import": "importSheet",
  process: "process",
  report: "exportReport",
}))
  $(id).addEventListener("click", () => action(method));
document.querySelectorAll("[data-filter]").forEach((button) =>
  button.addEventListener("click", () => {
    filter = button.dataset.filter;
    page = 0;
    document.querySelectorAll("[data-filter]").forEach((b) => {
      b.classList.toggle("active", b === button);
      b.setAttribute("aria-pressed", String(b === button));
    });
    render();
  }),
);
$("search").addEventListener("input", (e) => {
  query = e.target.value.toLocaleLowerCase("pt-BR").trim();
  page = 0;
  render();
});
$("previous").addEventListener("click", () => {
  page--;
  render();
});
$("next").addEventListener("click", () => {
  page++;
  render();
});
if (api) {
  initIbgeDialog(api);
  api.onUpdate((state) => {
    current = state;
    render();
  });
  current = await api.getState();
  render();
} else {
  localNotice =
    "Abra o aplicativo pelo Electron para importar planilhas e conectar ao SAP.";
  render();
}
