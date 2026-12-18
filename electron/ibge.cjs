const CATALOG_HEADERS = ["Estado", "Nome da cidade", "Codigo do IBGE"];
const PAGE_SIZE = 50;
let catalog;

function extractRecords(source) {
  const records = [];
  function visit(value) {
    if (!value || typeof value !== "object") return;
    if (!Array.isArray(value) && Object.hasOwn(value, "IbgeCode")) {
      const state = value.State ?? value.States;
      if (
        typeof state !== "string" ||
        typeof value.Name !== "string" ||
        (value.IbgeCode !== null && typeof value.IbgeCode !== "string")
      )
        throw new Error("Registro inválido na lista de códigos IBGE.");
      records.push(Object.freeze({
        State: state,
        Name: value.Name,
        IbgeCode: value.IbgeCode,
      }));
      return;
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(source);
  if (!records.length) throw new Error("A lista de códigos IBGE está vazia.");
  return Object.freeze(records);
}

function getCatalog() {
  if (!catalog) {
    try {
      catalog = extractRecords(require("../assets/CodIBGE.json"));
    } catch {
      throw new Error("Não foi possível carregar a lista local CodIBGE.json.");
    }
  }
  return catalog;
}

const normalize = (value) => value.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();

function searchIbge(filters = {}) {
  if (!filters || typeof filters !== "object" || Array.isArray(filters) ||
      Object.keys(filters).some(key => !["state", "name", "code", "page"].includes(key)))
    throw new Error("Filtros da consulta IBGE inválidos.");
  const values = {};
  for (const key of ["state", "name", "code"]) {
    const value = filters[key] ?? "";
    if (typeof value !== "string" || value.length > 200)
      throw new Error("Preencha os filtros IBGE com textos de até 200 caracteres.");
    values[key] = normalize(value);
  }
  const requestedPage = filters.page ?? 0;
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 0)
    throw new Error("Página da consulta IBGE inválida.");
  const all = getCatalog();
  const matches = all.filter(row =>
    (!values.state || normalize(row.State) === values.state) &&
    (!values.name || normalize(row.Name).includes(values.name)) &&
    (!values.code || normalize(row.IbgeCode ?? "").includes(values.code)));
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1));
  return {
    total: all.length,
    filtered: matches.length,
    page,
    pageSize: PAGE_SIZE,
    states: [...new Set(all.map(row => row.State))].sort(),
    rows: matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
  };
}

module.exports = { CATALOG_HEADERS, extractRecords, getCatalog, searchIbge };
