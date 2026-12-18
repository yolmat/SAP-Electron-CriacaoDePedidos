const path = require("node:path");
const fs = require("node:fs");

function installWindowsBuildCompatibility(
  output,
  { prototype, extractUninstaller, platform = process.platform } = {},
) {
  if (platform !== "win32") return () => {};
  prototype ||= require("app-builder-lib/out/vm/WineVm").WineVmManager.prototype;
  extractUninstaller ||= require("app-builder-lib/out/targets/nsis/nsisUtil").UninstallerReader.exec;
  const original = prototype.execWine;
  if (typeof original !== "function" || typeof extractUninstaller !== "function")
    throw new Error("Empacotador NSIS incompatível com o leitor de desinstalador.");
  const root = path.resolve(output) + path.sep;
  const patched = async function (input) {
    if (input.options?.env?.__COMPAT_LAYER !== "RunAsInvoker" ||
        !path.resolve(input.file).startsWith(root) ||
        (input.appArgs || []).length || !input.file.endsWith(".exe"))
      return original.call(this, input);
    // Leitor oficial do SDK: gera o desinstalador sem executar o helper.
    const destination = path.join(path.dirname(input.file), path.basename(input.file, "exe") + "__uninstaller.exe");
    if (!path.resolve(destination).startsWith(root))
      throw new Error("Destino de desinstalador inválido.");
    await extractUninstaller(input.file, destination);
    const header = Buffer.alloc(2), handle = fs.openSync(destination, "r");
    try {
      if (fs.readSync(handle, header, 0, 2, 0) !== 2 || header.toString() !== "MZ" || fs.statSync(destination).size < 128)
        throw new Error("Desinstalador NSIS inválido.");
    } finally {
      fs.closeSync(handle);
    }
    console.log("Desinstalador NSIS gerado pelo leitor oficial, sem executar o helper.");
    return "";
  };
  prototype.execWine = patched;
  return () => { if (prototype.execWine === patched) prototype.execWine = original; };
}

module.exports = { installWindowsBuildCompatibility };
