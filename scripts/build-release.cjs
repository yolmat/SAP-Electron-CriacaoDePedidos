const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dotenv = require("dotenv");
const { build, Platform, Arch } = require("electron-builder");
const { encrypt, decrypt } = require("./security/envelope.cjs");
const { generateRuntime } = require("./security/runtime-generator.cjs");
const verify = require("./security/verify.cjs");
const { prepareRelease } = require("./prepare-release.cjs");
const { registerSecrets, redactText } = require("../electron/redact.cjs");
const { installWindowsBuildCompatibility } = require("./security/windows-builder.cjs");
async function buildRelease(target = "zip", envFile = ".env") {
  if (!["zip", "portable", "nsis", "all"].includes(target))
    throw new Error("Alvo de build inválido.");
  const root = path.resolve(__dirname, "..");
  const source = path.resolve(root, envFile);
  const plain = fs.readFileSync(source);
  if (!plain.length) throw new Error("Arquivo .env vazio.");
  const sourceHash = verify.hash(plain);
  registerSecrets(dotenv.parse(plain));
  const key = crypto.randomBytes(32);
  const parent = path.join(root, ".secure-build");
  fs.mkdirSync(parent, { recursive: true });
  const stage = fs.mkdtempSync(path.join(parent, "session-"));
  const output = path.join(root, "dist", "secure", target);
  let success = false;
  let expected;
  let restoreWindowsEnvironment = () => {};
  const stdout = process.stdout.write.bind(process.stdout),
    stderr = process.stderr.write.bind(process.stderr);
  process.stdout.write = (chunk, ...args) =>
    stdout(
      redactText(Buffer.isBuffer(chunk) ? chunk.toString() : chunk),
      ...args,
    );
  process.stderr.write = (chunk, ...args) =>
    stderr(
      redactText(Buffer.isBuffer(chunk) ? chunk.toString() : chunk),
      ...args,
    );
  try {
    const encrypted = encrypt(plain, key),
      roundtrip = decrypt(encrypted, key);
    try {
      if (!roundtrip.equals(plain))
        throw new Error("Validação criptográfica falhou.");
    } finally {
      roundtrip.fill(0);
    }
    const runtime = generateRuntime(key);
    fs.writeFileSync(path.join(stage, ".env.enc"), encrypted, { mode: 0o600 });
    fs.writeFileSync(path.join(stage, "secure-runtime.cjs"), runtime, {
      mode: 0o600,
    });
    await prepareRelease(stage);
    if (verify.hash(fs.readFileSync(source)) !== sourceHash)
      throw new Error("Arquivo .env mudou durante o build.");
    // Saída exclusiva por alvo. Não reaproveita distribuições antigas contendo .env.
    fs.mkdirSync(path.dirname(output), { recursive: true });
    verify.removeInside(path.join(root, "dist", "secure"), output);
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    );
    const targets = target === "all" ? ["zip", "portable", "nsis"] : [target];
    const artifacts = [];
    const config = {
      ...pkg.build,
      asar: true,
      directories: { ...pkg.build.directories, output },
      files: [
        ...pkg.build.files,
        { from: stage, to: "electron", filter: ["secure-runtime.cjs"] },
      ],
      extraFiles: [
        { from: path.join(stage, "Lopes_Codigos_IBGE.xlsx"), to: "Lopes_Codigos_IBGE.xlsx" },
        { from: path.join(stage, "LEIA-ME.md"), to: "LEIA-ME.md" },
        {
          from: path.join(stage, "Lopes_Planilha_Pedidos.xlsx"),
          to: "Lopes_Planilha_Pedidos.xlsx",
        },
      ],
      extraResources: [{ from: path.join(stage, ".env.enc"), to: ".env.enc" }],
      beforePack: async () => {
        if (verify.hash(fs.readFileSync(source)) !== sourceHash)
          throw new Error("Origem da configuração mudou.");
      },
      afterPack: async (context) => {
        expected = await verify.verifyUnpacked(context.appOutDir, {
          plain,
          key,
          encrypted,
        });
      },
      artifactBuildCompleted: async (event) => {
        if (event.file && /\.(zip|exe)$/i.test(event.file)) {
          if (!expected) throw new Error("Pacote não validado.");
          if (event.file.endsWith(".zip"))
            await verify.verifyZip(event.file, expected);
          else await verify.verifyExecutable(event.file, expected, stage);
          artifacts.push(path.basename(event.file));
        }
      },
    };
    console.log(
      "Criptografia AES-256-GCM validada. Iniciando empacotamento protegido.",
    );
    restoreWindowsEnvironment = installWindowsBuildCompatibility(output);
    const paths = await build({
      projectDir: root,
      targets: Platform.WINDOWS.createTarget(targets, Arch.x64),
      config,
      publish: "never",
    });
    if (
      !artifacts.length ||
      targets.some(
        (t) =>
          !artifacts.some((name) =>
            t === "zip"
              ? name.endsWith(".zip")
              : t === "portable"
                ? name.includes("-Portable-")
                : name.includes("-Setup-"),
          ),
      )
    )
      throw new Error("Nem todos os artefatos foram validados.");
    if (verify.hash(fs.readFileSync(source)) !== sourceHash)
      throw new Error("Arquivo .env original foi alterado.");
    fs.writeFileSync(
      path.join(output, "SECURITY-VALIDATION.json"),
      JSON.stringify(
        {
          version: pkg.version,
          algorithm: "AES-256-GCM",
          keyBytes: 32,
          ivBytes: 12,
          tagBytes: 16,
          artifacts: artifacts.sort(),
          checks: [
            "authenticated-roundtrip",
            "main-only-runtime",
            "no-plaintext-env",
            "no-plaintext-credentials",
            "no-raw-key",
            "no-source-maps",
            "final-artifact-payload",
          ],
          runtimeHash: expected.asarHash,
          configurationHash: expected.envHash,
        },
        null,
        2,
      ) + "\n",
    );
    success = true;
    console.log(
      "Artefatos verificados. Distribuição protegida concluída: " +
        path.relative(root, output),
    );
    return paths;
  } finally {
    restoreWindowsEnvironment();
    process.stdout.write = stdout;
    process.stderr.write = stderr;
    key.fill(0);
    plain.fill(0);
    for (const pattern of expected?.patterns || []) pattern.fill(0);
    verify.removeInside(parent, stage);
    if (!success && fs.existsSync(output))
      verify.removeInside(path.join(root, "dist", "secure"), output);
  }
}
module.exports = { buildRelease };
if (require.main === module) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith("--")) || "zip";
  const env = args.find((a) => a.startsWith("--env-source="));
  buildRelease(target, env ? env.slice(13) : ".env").catch((error) => {
    console.error(
      "Build protegido interrompido. Verifique a origem .env, as ferramentas de empacotamento e os testes de segurança. Nenhum artefato não validado deve ser distribuído.",
    );
    console.error("Motivo: " + redactText(error.message));
    process.exitCode = 1;
    process.on("exit", () => {
      process.exitCode = 1;
    });
  });
}
