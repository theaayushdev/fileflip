const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("fileflip", {
  platform: process.platform,
  getFiles: () => ipcRenderer.invoke("get-files"),
  setFiles: (list) => ipcRenderer.invoke("set-files", list),
  onFiles: (cb) => ipcRenderer.on("files", (_e, list) => cb(list)),
  onShown: (cb) => ipcRenderer.on("shown", () => cb()),
  convert: (target, list, opts) => ipcRenderer.invoke("convert", target, list, opts),
  showInFolder: (p) => ipcRenderer.invoke("show-in-folder", p),
  close: () => ipcRenderer.invoke("close"),
  pathForFile: (file) => webUtils.getPathForFile(file),
  dragOut: (file) => ipcRenderer.send("drag-out", file),
  onDragDone: (cb) => ipcRenderer.on("drag-done", () => cb()),
  share: (files) => ipcRenderer.invoke("share", files),
  fileSizes: (files) => ipcRenderer.invoke("file-sizes", files),
  stopShare: () => ipcRenderer.invoke("stop-share"),
  onShareSent: (cb) => ipcRenderer.on("share-sent", () => cb()),
});
