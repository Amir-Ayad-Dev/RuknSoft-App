const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("RuknVault", {
  loadDB: () => ipcRenderer.invoke("db:load"),
  saveDB: (state) => ipcRenderer.invoke("db:save", state),
  exportBackup: (state) => ipcRenderer.invoke("backup:export", state),
  importBackup: () => ipcRenderer.invoke("backup:import"),
  getBackupInfo: () => ipcRenderer.invoke("backup:info")
});