const FIELDS = require("./schema.cjs");
const HEADERS = FIELDS.map((f) => f[0]);
const EXTRA_HEADERS = [
  "UnitPrice",
  "MainUsage",
  "DistributeExpense",
  "TaxId0",
  "TaxId1",
  "TaxId3",
  "TaxId4",
  "Comments",
];
const TABLE_HEADERS = ["Status do processo", ...HEADERS, ...EXTRA_HEADERS];
const LABELS = {
  pending: "Sem envio",
  lookup: "Consultando CPF/CNPJ",
  sending: "Criando pedido",
  success: "Pedido criado",
  error: "Não criado",
  invalid: "Dados inválidos",
  uncertain: "Conferir no SAP",
};
function text(v) {
  if (v == null) return "";
  if (v instanceof Date) return date(v);
  if (typeof v === "object") {
    if ("formula" in v || "sharedFormula" in v)
      throw new Error("Fórmulas não são aceitas. Cole somente os valores.");
    if (v.richText)
      return v.richText
        .map((x) => x.text)
        .join("")
        .trim();
    if (typeof v.text === "string") return v.text.trim();
    throw new Error("Conteúdo de célula não suportado.");
  }
  return String(v).trim();
}
function date(value) {
  let y, m, d;
  if (value instanceof Date && !isNaN(value))
    [y, m, d] = [
      value.getUTCFullYear(),
      value.getUTCMonth() + 1,
      value.getUTCDate(),
    ];
  else {
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(value));
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (br) [, d, m, y] = br.map(Number);
    else if (iso) [, y, m, d] = iso.map(Number);
    else throw new Error("Data: use DD/MM/AAAA ou AAAA-MM-DD.");
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    y < 1900 ||
    y > 2100 ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  )
    throw new Error("Data inválida.");
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function numeric(v, label, type) {
  const s = String(v).trim();
  let n;
  if (typeof v === "number") n = v;
  else if (/^[-+]?\d+(\.\d{3})*,\d+$/.test(s))
    n = Number(s.replaceAll(".", "").replace(",", "."));
  else if (/^[-+]?\d+(\.\d+)?$/.test(s)) n = Number(s);
  else throw new Error(label + ": informe um número válido.");
  if (!Number.isFinite(n) || Math.abs(n) > 999999999999.99)
    throw new Error(label + ": número fora do limite.");
  if (type === "integer" && (!Number.isSafeInteger(n) || n <= 0))
    throw new Error(label + ": informe inteiro positivo.");
  if ((type === "positive" || type === "money") && n <= 0)
    throw new Error(label + ": deve ser maior que zero.");
  if (type === "money" && Math.abs(n * 100 - Math.round(n * 100)) > 0.001)
    throw new Error(label + ": use até duas casas decimais.");
  return n;
}
function parseRow(cells, id) {
  const row = {
    id,
    display: cells.map((v) =>
      v instanceof Date
        ? isNaN(v)
          ? "Data inválida"
          : v.toISOString().slice(0, 10)
        : typeof v === "object" && v !== null
          ? "[conteúdo não suportado]"
          : String(v ?? ""),
    ),
    status: "pending",
    message: "Sem envio",
  };
  try {
    const data = {};
    FIELDS.forEach(([label, key, type, required, defaultValue], i) => {
      const value = text(cells[i]);
      if (value === "") {
        if (required) throw new Error(label + ": obrigatório.");
        if (type === "string")
          data[key] = defaultValue !== undefined
            ? defaultValue
            : key === "U_UPP_ImovelExterior" ? "N" : "";
        return;
      }
      if (type === "cep") {
        if (!/^\d{8}$/.test(value))
          throw new Error("Cep: informe 8 dígitos, sem caracteres especiais.");
        data[key] = Number(value);
      } else if (type === "date")
        data[key] = date(cells[i] instanceof Date ? cells[i] : value);
      else if (type === "string") data[key] = value;
      else
        data[key] = numeric(
          typeof cells[i] === "number" ? cells[i] : value,
          label,
          type,
        );
    });
    row.data = data;
  } catch (e) {
    row.status = "invalid";
    row.message = e.message;
  }
  return row;
}
function taxFields(taxId) {
  if (typeof taxId !== "string")
    throw new Error("U_UPPTaxId não encontrado no cadastro do cliente.");
  const value = taxId.trim();
  if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(value))
    return { TaxId0: "", TaxId1: "Isento", TaxId3: "", TaxId4: value };
  if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(value))
    return { TaxId0: value, TaxId1: "Isento", TaxId3: "", TaxId4: "" };
  throw new Error(
    "U_UPPTaxId ausente ou inválido. Use CPF 000.000.000-00 ou CNPJ 00.000.000/0000-00.",
  );
}
function payload(data, taxId) {
  const { ItemCode, Quantity, Usage, CostingCode, WarehouseCode, ...header } =
    data;
  return {
    ...header,
    U_TX_OrigemIbge: text(data.U_TX_OrigemIbge) || null,
    DocumentLines: [
      {
        ItemCode,
        Quantity,
        UnitPrice: data.DocTotal,
        Usage,
        CostingCode,
        DistributeExpense: "tNO",
        WarehouseCode,
      },
    ],
    TaxExtension: { ...taxFields(taxId), MainUsage: Usage },
    Comments: "Pedido Criado Via API",
    U_UPP_StatusLopesNet: 4,
  };
}
function extraValues(row) {
  let tax = {};
  try {
    tax = taxFields(row.taxId);
  } catch {}
  return [
    row.data?.DocTotal ?? "",
    row.data?.Usage ?? "",
    "tNO",
    tax.TaxId0 ?? "",
    "Isento",
    "",
    tax.TaxId4 ?? "",
    "Pedido Criado Via API",
  ];
}
function recoverRows(rows) {
  if (
    !Array.isArray(rows) ||
    rows.some(
      (r) =>
        !r ||
        !Number.isSafeInteger(r.id) ||
        !Array.isArray(r.display) ||
        ![31, HEADERS.length].includes(r.display.length) ||
        !Object.hasOwn(LABELS, r.status),
    )
  )
    throw new Error("Lote salvo inválido.");
  for (const row of rows) {
    if (row.display.length === 31) {
      row.display.splice(28, 0, "");
      if (row.data) row.data.U_TX_OrigemIbge = null;
    }
    if (row.status === "sending")
      Object.assign(row, {
        status: "uncertain",
        message: "Envio interrompido. Confira no SAP antes de reenviar.",
      });
    if (row.status === "lookup")
      Object.assign(row, { status: "pending", message: "Sem envio" });
    if (row.status === "pending") {
      const parsed = parseRow(row.display, row.id);
      if (parsed.status === "invalid")
        throw new Error("Lote salvo contém dados inválidos.");
      row.data = parsed.data;
    }
  }
  return rows;
}
module.exports = {
  FIELDS,
  HEADERS,
  TABLE_HEADERS,
  LABELS,
  parseRow,
  payload,
  taxFields,
  extraValues,
  recoverRows,
  date,
};
