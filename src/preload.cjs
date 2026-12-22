const { contextBridge, ipcRenderer, webUtils } = require("electron");

// An isolated-world listener grants one clipboard/share operation per real user gesture.
let grant;
function allow(action) {
  grant = action;
  setTimeout(() => { if (grant === action) grant = null; }, 1500);
}
window.addEventListener("keydown", event => {
  if (!event.isTrusted || event.repeat || !(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() === "v") allow("paste-files");
  if (event.key.toLowerCase() === "c") allow("copy-files");
}, true);
window.addEventListener("click", event => {
  if (event.isTrusted && event.target.closest?.("#phone,#front-phone")) allow("share");
}, true);

async function invokeOnce(channel, ...args) {
  if (grant !== channel) throw new Error("User gesture required");
  grant = null;
  return ipcRenderer.invoke(channel, ...args);
}

contextBridge.exposeInMainWorld("fileflip", {
  platform: process.platform,
  pasteFiles: () => invokeOnce("paste-files"),
  copyFiles: (files) => invokeOnce("copy-files", files),
  browseFiles: () => ipcRenderer.invoke("browse-files"),
  getFiles: () => ipcRenderer.invoke("get-files"),
  setFiles: (list) => ipcRenderer.invoke("set-files", list),
  onFiles: (cb) => ipcRenderer.on("files", (_e, list) => cb(list)),
  convert: (target, list, opts) => ipcRenderer.invoke("convert", target, list, opts),
  showInFolder: (p) => ipcRenderer.invoke("show-in-folder", p),
  minimize: () => ipcRenderer.invoke("minimize"),
  moveStart: () => ipcRenderer.send("move-start"),
  move: () => ipcRenderer.send("move"),
  moveEnd: () => ipcRenderer.send("move-end"),
  close: () => ipcRenderer.invoke("close"),
  dropFiles: (files) => ipcRenderer.invoke("drop-files", files.map(f => webUtils.getPathForFile(f)).filter(Boolean)),
  cancel: () => ipcRenderer.invoke("cancel"),
  dragOut: (file) => ipcRenderer.send("drag-out", file),
  onDragDone: (cb) => ipcRenderer.on("drag-done", () => cb()),
  share: (files) => invokeOnce("share", files),
  fileSizes: (files) => ipcRenderer.invoke("file-sizes", files),
  stopShare: () => ipcRenderer.invoke("stop-share"),
  onShareSent: (cb) => ipcRenderer.on("share-sent", (_e, remaining) => cb(remaining)),
  onShareExpired: (cb) => ipcRenderer.on("share-expired", () => cb()),
});
