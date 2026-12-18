import { escape } from "./components.js";

export function initIbgeDialog(api) {
  const $ = id => document.getElementById(id);
  const dialog = $("ibge-dialog");
  let page = 0;
  let request = 0;
  let timer;

  async function search() {
    clearTimeout(timer);
    const currentRequest = ++request;
    $("ibge-results").setAttribute("aria-busy", "true");
    $("ibge-status").textContent = "Consultando códigos…";
    $("ibge-error").hidden = true;
    $("ibge-previous").disabled = true;
    $("ibge-next").disabled = true;
    try {
      const result = await api.searchIbge({
        state: $("ibge-state").value,
        name: $("ibge-name").value,
        code: $("ibge-code").value,
        page,
      });
      if (currentRequest !== request || !dialog.open) return;
      if (result.error) throw new Error(result.error);
      const selectedState = $("ibge-state").value;
      $("ibge-state").innerHTML = '<option value="">Todos os estados</option>' + result.states
        .map(state => `<option value="${escape(state)}">${escape(state === "EX" ? "EX — Exterior" : state)}</option>`).join("");
      $("ibge-state").value = selectedState;
      page = result.page;
      $("ibge-body").innerHTML = result.rows.map(row =>
        `<tr><td>${escape(row.State)}</td><td>${escape(row.Name)}</td><td class="ibge-code">${row.IbgeCode === null ? '<span class="ibge-unavailable">Não informado</span>' : escape(row.IbgeCode)}</td></tr>`).join("");
      $("ibge-empty").hidden = result.filtered !== 0;
      $("ibge-status").textContent = `${result.filtered.toLocaleString("pt-BR")} de ${result.total.toLocaleString("pt-BR")} registros`;
      $("ibge-page-label").textContent = result.filtered
        ? `${(page * result.pageSize + 1).toLocaleString("pt-BR")}–${Math.min((page + 1) * result.pageSize, result.filtered).toLocaleString("pt-BR")}`
        : "0 resultados";
      $("ibge-previous").disabled = page === 0;
      $("ibge-next").disabled = (page + 1) * result.pageSize >= result.filtered;
      $("ibge-results").scrollTop = 0;
    } catch (error) {
      if (currentRequest !== request || !dialog.open) return;
      $("ibge-body").innerHTML = "";
      $("ibge-empty").hidden = true;
      $("ibge-page-label").textContent = "";
      $("ibge-status").textContent = "Consulta indisponível";
      $("ibge-error").textContent = error.message;
      $("ibge-error").hidden = false;
    } finally {
      if (currentRequest === request) $("ibge-results").setAttribute("aria-busy", "false");
    }
  }

  $("ibge-open").addEventListener("click", () => {
    page = 0;
    dialog.showModal();
    search();
  });
  $("ibge-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    request++;
    $("ibge-results").setAttribute("aria-busy", "false");
  });
  dialog.addEventListener("click", event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog &&
        (event.clientX < rect.left || event.clientX > rect.right ||
         event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  });
  $("ibge-filters").addEventListener("submit", event => {
    event.preventDefault();
    page = 0;
    search();
  });
  for (const id of ["ibge-name", "ibge-code"]) $(id).addEventListener("input", () => {
    page = 0;
    // Invalida a resposta anterior assim que o filtro muda.
    request++;
    clearTimeout(timer);
    timer = setTimeout(search, 150);
  });
  $("ibge-state").addEventListener("change", () => { page = 0; search(); });
  $("ibge-clear").addEventListener("click", () => {
    for (const id of ["ibge-name", "ibge-code", "ibge-state"]) $(id).value = "";
    page = 0;
    search();
    $("ibge-name").focus();
  });
  $("ibge-previous").addEventListener("click", () => { page--; search(); });
  $("ibge-next").addEventListener("click", () => { page++; search(); });
}
