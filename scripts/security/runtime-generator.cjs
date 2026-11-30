const crypto = require("node:crypto");
// Esta função será serializada, receberá identificadores aleatórios e ficará no ASAR.
function template(__file, __a, __b, __p) {
  let __key, __chunk, __plain;
  try {
    if (process.type && process.type !== "browser") throw new Error();
    const __fs = require("node:fs"),
      __crypto = require("node:crypto");
    const __env = JSON.parse(__fs.readFileSync(__file, "utf8"));
    if (
      __env.v !== 1 ||
      __env.alg !== "aes-256-gcm" ||
      Object.keys(__env).sort().join(",") !== "alg,data,iv,tag,v"
    )
      throw new Error();
    function __decode(__text, __size) {
      if (
        typeof __text !== "string" ||
        !__text.length ||
        __text.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(__text)
      )
        throw new Error();
      const __bytes = Buffer.from(__text, "base64");
      if (
        __bytes.toString("base64") !== __text ||
        (__size && __bytes.length !== __size)
      )
        throw new Error();
      return __bytes;
    }
    __key = Buffer.alloc(32);
    for (let __i = 0; __i < 32; __i++)
      __key[__p[__i]] =
        ((__a[__i] - 71 + 256) % 256) ^ ((__b[__i] - 193 + 256) % 256);
    const __decipher = __crypto.createDecipheriv(
      "aes-256-gcm",
      __key,
      __decode(__env.iv, 12),
      { authTagLength: 16 },
    );
    __decipher.setAAD(Buffer.from("LOPES_ENV:1:aes-256-gcm"));
    __decipher.setAuthTag(__decode(__env.tag, 16));
    __chunk = __decipher.update(__decode(__env.data));
    __plain = Buffer.concat([__chunk, __decipher.final()]);
    return __plain.toString("utf8");
  } catch {
    throw new Error(
      "Não foi possível carregar a configuração protegida. Reinstale o pacote completo.",
    );
  } finally {
    __key?.fill(0);
    __chunk?.fill(0);
    __plain?.fill(0);
  }
}
function generateRuntime(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32)
    throw new Error("Chave inválida.");
  const mask = crypto.randomBytes(32),
    perm = Array.from({ length: 32 }, (_, i) => i);
  for (let i = 31; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const a = perm.map((i) => (mask[i] + 71) % 256),
    b = perm.map((i) => ((mask[i] ^ key[i]) + 193) % 256);
  mask.fill(0);
  let code =
    "module.exports=function(__path){return (" +
    template.toString() +
    ")(__path," +
    JSON.stringify(a) +
    "," +
    JSON.stringify(b) +
    "," +
    JSON.stringify(perm) +
    ");};";
  const ids = new Map();
  code = code.replace(/\b__[a-zA-Z0-9_]+\b/g, (id) => {
    if (!ids.has(id))
      ids.set(id, "_0x" + crypto.randomBytes(6).toString("hex"));
    return ids.get(id);
  });
  return code
    .split("\n")
    .map((line) => line.trim())
    .join("");
}
module.exports = { generateRuntime };
