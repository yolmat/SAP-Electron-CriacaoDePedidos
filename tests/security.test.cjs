const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const Module = require("node:module");
const { Readable } = require("node:stream");
const { encrypt, decrypt } = require("../scripts/security/envelope.cjs");
const {
  generateRuntime,
} = require("../scripts/security/runtime-generator.cjs");
const verify = require("../scripts/security/verify.cjs");
const root = path.resolve(__dirname, "..");
const fixture = Buffer.from(
  '# fixture fictícia\nSAP_BASE_URL=https://sap.fixture.invalid/b1s/v1/\nSAP_COMPANY_DB=FAKE_DB_SECURITY\nSAP_USERNAME=fake_user_security\nSAP_PASSWORD="FAKE-password-security-19!"\nSAP_TIMEOUT_MS=12000\nCUSTOM_VALUE=preservado\n',
);
function temp() {
  const parent = path.join(root, "artifacts", "security-tests");
  fs.mkdirSync(parent, { recursive: true });
  return fs.mkdtempSync(path.join(parent, "case-"));
}
function cleanup(dir) {
  verify.removeInside(path.join(root, "artifacts", "security-tests"), dir);
}
function evaluate(code) {
  const m = new Module(path.join(root, "runtime-fixture.cjs"), module);
  m.filename = path.join(root, "runtime-fixture.cjs");
  m.paths = module.paths;
  m._compile(code, m.filename);
  return m.exports;
}
function setup(dir, key) {
  const app = path.join(dir, "app"),
    electron = path.join(app, "electron"),
    resources = path.join(dir, "resources");
  fs.mkdirSync(electron, { recursive: true });
  fs.mkdirSync(resources, { recursive: true });
  for (const name of ["config.cjs", "redact.cjs"])
    fs.copyFileSync(
      path.join(root, "electron", name),
      path.join(electron, name),
    );
  fs.writeFileSync(
    path.join(electron, "secure-runtime.cjs"),
    generateRuntime(key),
  );
  fs.writeFileSync(path.join(resources, ".env.enc"), encrypt(fixture, key));
  fs.writeFileSync(path.join(app, ".env"), fixture);
  return { app, electron, resources };
}
function child(app, resources, mode = "production", extra = {}) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const k of Object.keys(env)) if (k.startsWith("SAP_")) delete env[k];
  Object.assign(env, extra);
  const code = String.raw`
const fs=require('node:fs');const path=require('node:path');const [appPath,resources,mode]=process.argv.slice(1);process.resourcesPath=resources;const app={isPackaged:mode==='production',getAppPath:()=>appPath,getPath:()=>appPath};try{const {loadConfig}=require(path.join(appPath,'electron/config.cjs'));const config=loadConfig(app);const result={ok:true,correct:config.password==='FAKE-password-security-19!',username:config.username==='fake_user_security',override:config.password==='FAKE-override-72!',envRemoved:process.env.SAP_PASSWORD===undefined,timeout:config.timeoutMs};console.log(JSON.stringify(result));}catch(e){console.log(JSON.stringify({ok:false,message:e.message}));}
`;
  const result = spawnSync(
    process.execPath,
    ["-e", code, app, resources, mode],
    { env, encoding: "utf8", windowsHide: true },
  );
  assert.equal(result.status, 0, result.stderr);
  assert(!result.stdout.includes("FAKE-password-security-19!"));
  return JSON.parse(result.stdout.trim());
}

test("AES-256-GCM integral, IV aleatório 12 bytes, tag 16 e Base64 canônico", () => {
  const key = crypto.randomBytes(32);
  try {
    const a = encrypt(fixture, key),
      b = encrypt(fixture, key);
    const e = JSON.parse(a);
    assert.equal(e.alg, "aes-256-gcm");
    assert.equal(Buffer.from(e.iv, "base64").length, 12);
    assert.equal(Buffer.from(e.tag, "base64").length, 16);
    assert.notEqual(a, b);
    assert(!a.includes("SAP_PASSWORD"));
    assert(!a.includes("fake_user_security"));
    assert(decrypt(a, key).equals(fixture));
  } finally {
    key.fill(0);
  }
});
test("rejeita chave errada, tag/IV/ciphertext adulterados e formato corrompido", () => {
  const key = crypto.randomBytes(32),
    other = crypto.randomBytes(32);
  try {
    const original = encrypt(fixture, key);
    assert.throws(() => decrypt(original, other), /autenticidade/);
    for (const field of ["iv", "tag", "data"]) {
      const e = JSON.parse(original),
        b = Buffer.from(e[field], "base64");
      b[0] ^= 1;
      e[field] = b.toString("base64");
      assert.throws(() => decrypt(JSON.stringify(e), key), /autenticidade/);
    }
    for (const bad of [
      "",
      "not-json",
      JSON.stringify({ ...JSON.parse(original), v: 2 }),
      JSON.stringify({ ...JSON.parse(original), iv: "AA==" }),
    ])
      assert.throws(() => decrypt(bad, key), /autenticidade/);
  } finally {
    key.fill(0);
    other.fill(0);
  }
});
test("runtime ofuscado é relocável, não contém chave literal e nunca escreve plaintext", () => {
  const dir = temp(),
    key = crypto.randomBytes(32);
  try {
    const cipher = path.join(dir, ".env.enc");
    fs.writeFileSync(cipher, encrypt(fixture, key));
    const code = generateRuntime(key);
    assert(!code.includes(key.toString("base64")));
    assert(!code.includes(key.toString("hex")));
    assert.notEqual(code, generateRuntime(key));
    const open = evaluate(code);
    const original = fs.writeFileSync;
    fs.writeFileSync = () => {
      throw new Error("Gravação indevida em runtime");
    };
    try {
      assert.equal(open(cipher), fixture.toString());
    } finally {
      fs.writeFileSync = original;
    }
    const other = path.join(dir, "outro-computador");
    fs.mkdirSync(other);
    fs.copyFileSync(cipher, path.join(other, ".env.enc"));
    assert.equal(open(path.join(other, ".env.enc")), fixture.toString());
    assert.throws(
      () => open(path.join(dir, "missing.enc")),
      /configuração protegida/,
    );
    const bad = JSON.parse(fs.readFileSync(cipher));
    bad.tag = crypto.randomBytes(16).toString("base64");
    fs.writeFileSync(cipher, JSON.stringify(bad));
    assert.throws(() => open(cipher), /configuração protegida/);
  } finally {
    key.fill(0);
    cleanup(dir);
  }
});
test("produção descriptografa sem dependência de caminho/máquina e desenvolvimento conserva .env", () => {
  const dir = temp(),
    key = crypto.randomBytes(32);
  try {
    const paths = setup(dir, key),
      original = fs.readFileSync(path.join(paths.app, ".env"));
    const prod = child(paths.app, paths.resources);
    assert(prod.ok && prod.correct && prod.username && prod.envRemoved);
    assert.equal(prod.timeout, 12000);
    const dev = child(paths.app, paths.resources, "development");
    assert(dev.ok && dev.correct && dev.envRemoved);
    const overrides = child(paths.app, paths.resources, "production", {
      SAP_PASSWORD: "FAKE-override-72!",
    });
    assert(overrides.ok && overrides.override && overrides.envRemoved);
    assert(fs.readFileSync(path.join(paths.app, ".env")).equals(original));
    const relocated = path.join(dir, "relocado");
    fs.mkdirSync(path.join(relocated, "electron"), { recursive: true });
    for (const name of ["config.cjs", "redact.cjs", "secure-runtime.cjs"])
      fs.copyFileSync(
        path.join(paths.electron, name),
        path.join(relocated, "electron", name),
      );
    assert(child(relocated, paths.resources).correct);
  } finally {
    key.fill(0);
    cleanup(dir);
  }
});
test("produção recusa enc ausente/adulterado/chave trocada mesmo com .env e process.env válidos", () => {
  const dir = temp(),
    key = crypto.randomBytes(32),
    wrong = crypto.randomBytes(32);
  try {
    const p = setup(dir, key);
    const enc = path.join(p.resources, ".env.enc");
    fs.unlinkSync(enc);
    let result = child(p.app, p.resources, "production", {
      SAP_PASSWORD: "FAKE-override-72!",
    });
    assert.equal(result.ok, false);
    assert.match(result.message, /configuração protegida/);
    fs.writeFileSync(enc, "corrompido");
    assert.equal(child(p.app, p.resources).ok, false);
    fs.writeFileSync(enc, encrypt(fixture, wrong));
    assert.equal(child(p.app, p.resources).ok, false);
    assert(!fs.existsSync(path.join(p.resources, ".env")));
  } finally {
    key.fill(0);
    wrong.fill(0);
    cleanup(dir);
  }
});
test("runtime recusa Renderer e erros/retornos SAP não revelam credenciais", async () => {
  const dir = temp(),
    key = crypto.randomBytes(32);
  try {
    const enc = path.join(dir, ".env.enc");
    fs.writeFileSync(enc, encrypt(fixture, key));
    const before = process.type;
    process.type = "renderer";
    try {
      assert.throws(
        () => evaluate(generateRuntime(key))(enc),
        /configuração protegida/,
      );
    } finally {
      if (before === undefined) delete process.type;
      else process.type = before;
    }
    const { createServiceLayer } = require("../electron/service-layer.cjs");
    const pwd = "FAKE-secret-redaction-91!";
    const service = createServiceLayer(
      {
        baseUrl: "https://fixture.invalid/",
        companyDb: "FAKE_COMPANY",
        username: "FAKE_USERNAME",
        password: pwd,
      },
      async (route) => {
        if (route === "Login") return { SessionId: "fixture-session" };
        throw new Error("Recusado " + pwd + " FAKE_USERNAME FAKE_COMPANY");
      },
    );
    const { safeMessage, redactData } = require("../electron/redact.cjs");
    try {
      await service.getTaxId("C001");
    } catch (e) {
      assert(!safeMessage(e).includes(pwd));
      assert(!safeMessage(e).includes("FAKE_USERNAME"));
    }
    const response = redactData({ DocEntry: 1, Password: pwd, message: pwd });
    assert.equal(response.DocEntry, 1);
    assert(!JSON.stringify(response).includes(pwd));
  } finally {
    key.fill(0);
    cleanup(dir);
  }
});
test("inspeção detecta segredos entre chunks e exclui .env, chaves, mapas e scripts de build", async () => {
  const patterns = [Buffer.from("FAKE-secret-stream-19")];
  await assert.rejects(
    verify.scanStream(
      Readable.from([Buffer.from("FAKE-secret-"), Buffer.from("stream-19")]),
      patterns,
    ),
    /sensível/,
  );
  for (const name of [
    ".env",
    ".env.example",
    "resources/.env.local",
    "x.map",
    "x.key",
    "scripts/security/envelope.cjs",
    "../outside",
  ])
    assert.throws(() => verify.checkName(name));
  assert.doesNotThrow(() => verify.checkName("resources/.env.enc"));
});
test("todos os distribuíveis usam build protegido; falha de origem interrompe antes do empacotamento", () => {
  const p = require("../package.json");
  for (const name of [
    "build",
    "build:portable",
    "build:installer",
    "build:all",
  ])
    assert.match(p.scripts[name], /build-release\.cjs/);
  assert.equal(p.build.asar, true);
  assert.throws(() => verify.removeInside(root, root));
  const result = spawnSync(
    process.execPath,
    [
      "scripts/build-release.cjs",
      "zip",
      "--env-source=artifacts/INEXISTENTE.env",
    ],
    {
      cwd: root,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) => k !== "NODE_TEST_CONTEXT"),
      ),
      encoding: "utf8",
      windowsHide: true,
    },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /interrompido/);
  assert(!result.stderr.includes("SAP_PASSWORD="));
});

test("inspeciona payload executavel em caminho com acentos e rejeita .env e hashes divergentes", async () => {
  const dir = temp();
  const { execFileSync } = require("node:child_process");
  try {
    const tool =
      await require("app-builder-lib/out/toolsets/7zip").getPath7za();
    const content = path.join(dir, "content"),
      resources = path.join(content, "resources");
    fs.mkdirSync(resources, { recursive: true });
    const app = Buffer.from("fixture-asar-not-secret"),
      enc = Buffer.from("fixture-encrypted-not-secret");
    fs.writeFileSync(path.join(resources, "app.asar"), app);
    fs.writeFileSync(path.join(resources, ".env.enc"), enc);
    const archive = path.join(dir, "fixture.7z"),
      executable = path.join(dir, "fixture.exe");
    const pack = () => {
      fs.rmSync(archive, { force: true });
      execFileSync(tool, ["a", "-mx=0", archive, "resources"], {
        cwd: content,
        windowsHide: true,
        stdio: "ignore",
      });
      fs.writeFileSync(
        executable,
        Buffer.concat([Buffer.from("FAKE-SFX-STUB"), fs.readFileSync(archive)]),
      );
    };
    const expected = {
      asarHash: verify.hash(app),
      envHash: verify.hash(enc),
      patterns: [Buffer.from("FAKE-forbidden-secret-19!")],
    };
    pack();
    await verify.verifyExecutable(executable, expected, dir);
    await assert.rejects(
      verify.verifyExecutable(
        executable,
        { ...expected, envHash: "wrong" },
        dir,
      ),
      /divergente/,
    );
    fs.writeFileSync(path.join(resources, ".env"), "FAKE-forbidden-secret-19!");
    pack();
    await assert.rejects(
      verify.verifyExecutable(executable, expected, dir),
      /sem criptografia/,
    );
    assert(!fs.readdirSync(dir).some((name) => name.startsWith("inspect-")));
  } finally {
    cleanup(dir);
  }
});

test("NSIS usa leitor oficial só no helper do build e restaura o adaptador após falha", async () => {
  const { installWindowsBuildCompatibility } = require("../scripts/security/windows-builder.cjs");
  const dir = temp();
  let executed = 0, extracted = 0;
  const original = async () => { executed++; return "original"; };
  const prototype = { execWine: original };
  let restore = () => {};
  const input = { file: path.join(dir, "Setup.exe"), appArgs: [], options: { env: { __COMPAT_LAYER: "RunAsInvoker" } } };
  try {
    restore = installWindowsBuildCompatibility(dir, {
      platform: "win32", prototype,
      extractUninstaller: async (file, target) => {
        extracted++;
        assert.equal(file, input.file);
        assert(path.resolve(target).startsWith(path.resolve(dir) + path.sep));
        fs.writeFileSync(target, Buffer.concat([Buffer.from("MZ"), Buffer.alloc(128)]));
      },
    });
    await prototype.execWine(input);
    assert.equal(extracted, 1);
    assert.equal(executed, 0);
    await prototype.execWine({ ...input, appArgs: ["--other"] });
    await prototype.execWine({ ...input, file: path.join(path.dirname(dir), "outside.exe") });
    assert.equal(executed, 2);
    restore();
    assert.equal(prototype.execWine, original);
    restore = installWindowsBuildCompatibility(dir, {
      platform: "win32", prototype,
      extractUninstaller: async () => { throw new Error("Falha simulada"); },
    });
    await assert.rejects(prototype.execWine(input), /Falha simulada/);
  } finally {
    restore();
    assert.equal(prototype.execWine, original);
    cleanup(dir);
  }
});
