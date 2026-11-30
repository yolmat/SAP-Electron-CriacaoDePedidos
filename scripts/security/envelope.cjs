const crypto = require("node:crypto");
const ALGORITHM = "aes-256-gcm";
const AAD = Buffer.from("LOPES_ENV:1:aes-256-gcm");
function decode(value, size) {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    throw new Error("Formato criptográfico inválido.");
  const raw = Buffer.from(value, "base64");
  if (raw.toString("base64") !== value || (size && raw.length !== size))
    throw new Error("Formato criptográfico inválido.");
  return raw;
}
function encrypt(bytes, key) {
  if (
    !Buffer.isBuffer(key) ||
    key.length !== 32 ||
    !Buffer.isBuffer(bytes) ||
    !bytes.length
  )
    throw new Error("Entrada criptográfica inválida.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: 16,
  });
  cipher.setAAD(AAD);
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return JSON.stringify({
    v: 1,
    alg: ALGORITHM,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  });
}
function decrypt(text, key) {
  let chunk;
  try {
    if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error();
    const e = JSON.parse(text);
    if (
      e.v !== 1 ||
      e.alg !== ALGORITHM ||
      Object.keys(e).sort().join(",") !== "alg,data,iv,tag,v"
    )
      throw new Error();
    const cipher = crypto.createDecipheriv(ALGORITHM, key, decode(e.iv, 12), {
      authTagLength: 16,
    });
    cipher.setAAD(AAD);
    cipher.setAuthTag(decode(e.tag, 16));
    chunk = cipher.update(decode(e.data));
    return Buffer.concat([chunk, cipher.final()]);
  } catch {
    throw new Error(
      "Configuração cifrada ausente, inválida ou sem autenticidade.",
    );
  } finally {
    chunk?.fill(0);
  }
}
module.exports = { encrypt, decrypt };
