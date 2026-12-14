const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("fileflip", {
  platform: process.platform,
  getFiles: () => ipcRenderer.invoke("get-files"),
  setFiles: (list) => ipcRenderer.invoke("set-files", list),
  onFiles: (cb) => ipcRenderer.on("files", (_e, list) => cb(list)),
  convert: (target, list, opts) => ipcRenderer.invoke("convert", target, list, opts),
  showInFolder: (p) => ipcRenderer.invoke("show-in-folder", p),
  close: () => ipcRenderer.invoke("close"),
  pathForFile: (file) => webUtils.getPathForFile(file),
});
