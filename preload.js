// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    createFile: (filename, content) => ipcRenderer.invoke('create-file', filename, content),
    deleteFile: (filename) => ipcRenderer.invoke('delete-file', filename),
    readFile: (relPath) => ipcRenderer.invoke('read-file', relPath),
    writeFile: (relPath, data) => ipcRenderer.invoke('write-file', relPath, data),
    saveImage: (filename, pngDataUrl) => ipcRenderer.invoke('save-image', filename, pngDataUrl),
    reloadMainWindow: () => ipcRenderer.invoke('reload-main-window'),
    confirmDeleteCommand: (commandName) => ipcRenderer.invoke('confirm-delete-command', commandName),
    connectLive: (username) => ipcRenderer.invoke('tiktok-live-connect', username),
    disconnectLive: () => ipcRenderer.invoke('tiktok-live-disconnect'),
    openCommands: () => ipcRenderer.invoke('studio-open-commands'),
    queueSammiCommand: name => ipcRenderer.invoke('studio-queue-sammi-command', name),
    openWindowsVoices: () => ipcRenderer.invoke('studio-windows-voices'),
    onLiveEvent: (callback) => {
        ipcRenderer.on('tiktok-live-event', (_event, message) => callback(message));
    }
});
