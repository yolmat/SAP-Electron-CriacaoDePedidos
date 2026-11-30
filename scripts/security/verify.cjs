const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const Module = require("node:module");
const { spawn, execFileSync } = require("node:child_process");
const asar = require("@electron/asar");
const unzipper = require("unzipper");
const dotenv = require("dotenv");
const hash = (buffer) =>
  crypto.createHash("sha256").update(buffer).digest("hex");
function assert(value, message) {
  if (!value) throw new Error(message);
}
function patternsFor(plain, key) {
  const env = dotenv.parse(plain);
  const values = Object.entries(env)
    .filter(
      ([k, v]) =>
        /PASSWORD|PASSWD|SECRET|TOKEN|USERNAME|COMPANY_DB/i.test(k) && v,
    )
    .flatMap(([, v]) => [
      v,
      JSON.stringify(v).slice(1, -1),
      encodeURIComponent(v),
    ]);
  const patterns = values.flatMap((v) => [
    Buffer.from(v),
    Buffer.from(v, "utf16le"),
  ]);
  if (key)
    patterns.push(
      Buffer.from(key),
      Buffer.from(key.toString("base64")),
      Buffer.from(key.toString("hex")),
    );
  patterns.push(Buffer.from(plain));
  return patterns.filter((p) => p.length);
}
function checkName(name) {
  const parts = name.split(String.fromCharCode(92)).join("/").split("/");
  assert(!parts.some((p) => p === ".."), "Caminho inválido no pacote.");
  assert(!/^(?:\/|[a-z]:)/i.test(name), "Caminho absoluto no pacote.");
  const base = parts.at(-1);
  assert(
    !/^\.env(?:$|\.(?!enc$))/i.test(base),
    "Configuração sem criptografia no pacote.",
  );
  assert(
    !/\.(?:map|key|pem|pfx|p12)$/i.test(base),
    "Mapa de código ou chave no pacote.",
  );
  assert(
    !parts.includes(".secure-build") &&
      !parts.includes("scripts") &&
      !parts.some((p) =>
        /^(?:secure-env|runtime-generator|runtime-template|envelope)\.cjs$/i.test(
          p,
        ),
      ),
    "Arquivo exclusivo de build no pacote.",
  );
}
function scanner(patterns) {
  let tail = Buffer.alloc(0);
  const keep = Math.max(0, ...patterns.map((p) => p.length)) - 1;
  return (chunk) => {
    const buffer = Buffer.concat([tail, chunk]);
    for (const p of patterns)
      assert(!buffer.includes(p), "Conteúdo sensível encontrado no artefato.");
    tail = buffer.subarray(Math.max(0, buffer.length - keep));
  };
}
async function scanStream(stream, patterns) {
  const check = scanner(patterns);
  for await (const chunk of stream) check(chunk);
}
function evaluateRuntime(code) {
  const mod = new Module("secure-runtime-validation", module);
  mod.paths = module.paths;
  mod._compile(code.toString(), "secure-runtime-validation.cjs");
  return mod.exports;
}
async function verifyUnpacked(dir, { plain, key, encrypted }) {
  const archive = path.join(dir, "resources", "app.asar"),
    enc = path.join(dir, "resources", ".env.enc");
  assert(
    fs.existsSync(archive) && fs.existsSync(enc),
    "Pacote sem configuração protegida.",
  );
  const patterns = patternsFor(plain, key);
  for (const name of asar.listPackage(archive)) {
    let clean = name;
    while (clean[0] === "/" || clean.charCodeAt(0) === 92)
      clean = clean.slice(1);
    checkName(clean);
  }
  const code = asar.extractFile(archive, "electron/secure-runtime.cjs");
  const decrypted = Buffer.from(evaluateRuntime(code)(enc), "utf8");
  try {
    assert(
      decrypted.equals(plain),
      "Configuração protegida incompatível com o pacote.",
    );
  } finally {
    decrypted.fill(0);
  }
  assert(
    fs.readFileSync(enc).equals(Buffer.from(encrypted)),
    "Arquivo cifrado não corresponde ao build.",
  );
  async function walk(current, prefix = "") {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const name = prefix + entry.name;
      checkName(name);
      assert(!entry.isSymbolicLink(), "Links não são permitidos no pacote.");
      if (entry.isDirectory())
        await walk(path.join(current, entry.name), name + "/");
      else
        await scanStream(
          fs.createReadStream(path.join(current, entry.name)),
          patterns,
        );
    }
  }
  await walk(dir);
  return {
    asarHash: hash(fs.readFileSync(archive)),
    envHash: hash(fs.readFileSync(enc)),
    patterns,
  };
}
async function verifyZip(file, expected) {
  const zip = await unzipper.Open.file(file);
  let app = false,
    env = false;
  for (const entry of zip.files) {
    checkName(entry.path.replace(/\/$/, ""));
    if (entry.type !== "File") continue;
    if (entry.path === "resources/app.asar") {
      assert(
        hash(await entry.buffer()) === expected.asarHash,
        "ASAR divergente no ZIP.",
      );
      app = true;
    }
    if (entry.path === "resources/.env.enc") {
      assert(
        hash(await entry.buffer()) === expected.envHash,
        "Configuração divergente no ZIP.",
      );
      env = true;
    }
    await scanStream(entry.stream(), expected.patterns);
  }
  assert(app && env, "ZIP incompleto.");
}
function removeInside(root, target) {
  const resolved = path.resolve(target),
    base = path.resolve(root);
  assert(
    resolved.startsWith(base + path.sep),
    "Limpeza fora da pasta temporária.",
  );
  fs.rmSync(resolved, { recursive: true, force: true });
}
async function run7zStream(tool, args, patterns) {
  await new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const check = scanner(patterns);
    let failure;
    child.stdout.on("data", (chunk) => {
      try {
        check(chunk);
      } catch (e) {
        failure = e;
        child.kill();
      }
    });
    child.stderr.resume();
    child.on("error", () =>
      reject(new Error("Falha ao validar arquivo compactado.")),
    );
    child.on("close", (code) =>
      failure
        ? reject(failure)
        : code === 0
          ? resolve()
          : reject(new Error("Falha ao validar arquivo compactado.")),
    );
  });
}
async function verifyExecutable(file, expected, stage) {
  // NSIS guarda o pacote .7z sem recomprimir. Inspecionamos o payload sem executar o instalador.
  const tool = await require("app-builder-lib/out/toolsets/7zip").getPath7za();
  const bytes = fs.readFileSync(file);
  const signature = Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]);
  let position = -1,
    verified = false;
  while ((position = bytes.indexOf(signature, position + 1)) >= 0) {
    if (position + 32 > bytes.length) continue;
    const offset = bytes.readBigUInt64LE(position + 12),
      size = bytes.readBigUInt64LE(position + 20),
      length = 32n + offset + size;
    if (length > BigInt(bytes.length - position) || length < 32n) continue;
    const dir = fs.mkdtempSync(path.join(stage, "inspect-"));
    try {
      const archive = path.join(dir, "payload.7z");
      fs.writeFileSync(
        archive,
        bytes.subarray(position, position + Number(length)),
      );
      let list;
      try {
        list = execFileSync(tool, ["l", "-slt", "-ba", "-sccUTF-8", archive], {
          encoding: "utf8",
          windowsHide: true,
          maxBuffer: 16 * 1024 * 1024,
        });
      } catch {
        continue;
      }
      if (
        !list.includes("resources" + path.sep + "app.asar") &&
        !list.includes("resources/app.asar")
      )
        continue;
      const names = [...list.matchAll(/^Path = (.+)$/gm)].map((m) =>
        m[1].trim(),
      );
      for (const name of names) checkName(name);
      const get = (entry) =>
        execFileSync(tool, ["x", "-so", archive, entry], {
          windowsHide: true,
          maxBuffer: 100 * 1024 * 1024,
        });
      assert(
        hash(get("resources/app.asar")) === expected.asarHash,
        "ASAR divergente no executável.",
      );
      assert(
        hash(get("resources/.env.enc")) === expected.envHash,
        "Configuração divergente no executável.",
      );
      await run7zStream(tool, ["x", "-so", archive], expected.patterns);
      verified = true;
      break;
    } finally {
      removeInside(stage, dir);
    }
  }
  assert(
    verified,
    "Não foi possível validar o conteúdo do executável distribuível.",
  );
  await scanStream(fs.createReadStream(file), expected.patterns);
}
module.exports = {
  patternsFor,
  scanner,
  scanStream,
  checkName,
  evaluateRuntime,
  verifyUnpacked,
  verifyZip,
  verifyExecutable,
  removeInside,
  hash,
};
