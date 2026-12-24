const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("clasp", {
  act: (name, id) => ipcRenderer.send("act", name, id),
  panel: (callback) => ipcRenderer.on("panel", (_, name) => callback(name)),
  transform: (op, text) => ipcRenderer.invoke("transform", op, text),
  listen: (callback) => ipcRenderer.on("state", (_, state) => callback(state)),
});
