const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("clasp", {
  act: (name, id) => ipcRenderer.send("act", name, id),
  listen: (callback) => ipcRenderer.on("state", (_, state) => callback(state)),
});
