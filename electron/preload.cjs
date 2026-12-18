const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("lopes", {
  getState: () => ipcRenderer.invoke("state"),
  ping: () => ipcRenderer.invoke("ping"),
  importSheet: () => ipcRenderer.invoke("import"),
  downloadTemplate: () => ipcRenderer.invoke("template"),
  downloadIbge: () => ipcRenderer.invoke("ibge:export"),
  searchIbge: (filters) => ipcRenderer.invoke("ibge:search", filters),
  process: () => ipcRenderer.invoke("process"),
  exportReport: () => ipcRenderer.invoke("report"),
  onUpdate: (callback) => {
    const listener = (_, data) => callback(data);
    ipcRenderer.on("update", listener);
    return () => ipcRenderer.removeListener("update", listener);
  },
});
