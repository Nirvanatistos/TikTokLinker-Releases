const { app, BrowserWindow, Menu, ipcMain, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { createLiveSession, createNodeLiveSession } = require('./tiktok-live');

const isPackaged = app.isPackaged;
const dataPath = isPackaged ? path.dirname(app.getPath('exe')) : __dirname;
const uiPath = isPackaged && require('./package.json').studioUiInApp === true ? __dirname : dataPath;
const iconPath = isPackaged ? path.join(dataPath, 'icon.ico') : path.join(__dirname, 'build', 'icon.ico');

const sammiDir = path.join(dataPath, 'SammiComandos');
const comandosDir = path.join(dataPath, 'Comandos');
const publicDir = path.join(uiPath, 'public');

if (!fs.existsSync(sammiDir)) fs.mkdirSync(sammiDir, { recursive: true });
if (!fs.existsSync(comandosDir)) fs.mkdirSync(comandosDir, { recursive: true });
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

const windowStateDir = path.join(app.getPath('userData'), 'window-state');
const windowStateFile = path.join(windowStateDir, 'windows.json');

function defaultWindowState(type) {
    return type === 'commands'
        ? { width: 760, height: 700, x: undefined, y: undefined, maximized: false }
        : { width: 1024, height: 768, x: undefined, y: undefined, maximized: false };
}

function readWindowStates() {
    try {
        if (!fs.existsSync(windowStateFile)) return {};
        const data = JSON.parse(fs.readFileSync(windowStateFile, 'utf8'));
        return data && typeof data === 'object' ? data : {};
    } catch (err) {
        return {};
    }
}

function writeWindowStates(states) {
    try {
        if (!fs.existsSync(windowStateDir)) fs.mkdirSync(windowStateDir, { recursive: true });
        fs.writeFileSync(windowStateFile, JSON.stringify(states, null, 2), 'utf8');
    } catch (err) {
        console.error('[WINDOW] Error guardando estados:', err);
    }
}

function isVisibleOnSomeDisplay(state) {
    if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) return true;
    return screen.getAllDisplays().some(display => {
        const area = display.workArea;
        return state.x < area.x + area.width &&
            state.x + Math.max(100, state.width) > area.x &&
            state.y < area.y + area.height &&
            state.y + Math.max(100, state.height) > area.y;
    });
}

function getWindowState(type) {
    const defaults = defaultWindowState(type);
    const saved = readWindowStates()[type] || {};
    const isCommands = type === 'commands';
    const state = {
        ...defaults,
        ...saved,
        width: Math.max(isCommands ? 360 : 700, Number(saved.width) || defaults.width),
        height: Math.max(isCommands ? 400 : 500, Number(saved.height) || defaults.height),
        maximized: saved.maximized === true
    };

    if (!isVisibleOnSomeDisplay(state)) {
        state.x = undefined;
        state.y = undefined;
    }

    return state;
}

function saveWindowState(type, win) {
    if (!win || win.isDestroyed()) return;
    const states = readWindowStates();
    const bounds = win.getNormalBounds();
    states[type] = {
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        maximized: win.isMaximized()
    };
    writeWindowStates(states);
}

function attachWindowState(type, win) {
    let timer = null;
    const saveSoon = () => {
        clearTimeout(timer);
        timer = setTimeout(() => saveWindowState(type, win), 150);
    };

    win.on('resize', saveSoon);
    win.on('move', saveSoon);
    win.on('maximize', saveSoon);
    win.on('unmaximize', saveSoon);
    win.on('close', () => {
        clearTimeout(timer);
        saveWindowState(type, win);
    });

    if (getWindowState(type).maximized) {
        win.once('ready-to-show', () => win.maximize());
    }
}

function createWindowOptions(type, parent = null) {
    const state = getWindowState(type);
    const isCommands = type === 'commands';

    return {
        width: state.width,
        height: state.height,
        x: state.x,
        y: state.y,
        minWidth: isCommands ? 360 : 700,
        minHeight: isCommands ? 400 : 500,
        resizable: true,
        maximizable: true,
        minimizable: true,
        fullscreenable: true,
        autoHideMenuBar: isCommands,
        modal: isCommands,
        parent,
        icon: iconPath,
        webPreferences: {
            contextIsolation: true,
            preload: path.join(uiPath, 'preload.js'),
            nodeIntegration: false
        }
    };
}

ipcMain.handle('confirm-delete-command', async (event, commandName) => {
    const parent = BrowserWindow.fromWebContents(event.sender);
    const result = await new Promise(resolve => {
        const dialogWindow = new BrowserWindow({
            width: 430,
            height: 245,
            minWidth: 360,
            minHeight: 220,
            resizable: false,
            maximizable: false,
            minimizable: false,
            modal: true,
            parent,
            title: 'Confirmar eliminación',
            autoHideMenuBar: true,
            backgroundColor: '#111214',
            icon: iconPath,
            webPreferences: { contextIsolation: false, nodeIntegration: true }
        });

        const safeName = String(commandName || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

        const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Confirmar eliminación</title><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{background:#111214;color:#f2f3f5;font-family:Arial,sans-serif;padding:22px}.dialog{height:100%;display:flex;flex-direction:column}.eyebrow{margin:0 0 9px;color:#d9d2ff;font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase}.message{margin:0;line-height:1.45;font-size:14px}.command{color:#c4a7ff;font-weight:bold}.actions{display:flex;justify-content:flex-end;gap:9px;margin-top:auto}button{border:0;border-radius:8px;padding:10px 17px;color:#fff;cursor:pointer;font-size:13px;font-weight:bold}#no{background:#35363d}#no:hover{background:#454750}#yes{background:#d9536f}#yes:hover{background:#e26780}</style></head><body><div class="dialog"><p class="eyebrow">Confirmar eliminación</p><p class="message">¿Está seguro de que desea eliminar el comando <span class="command">_${safeName}</span>?</p><div class="actions"><button id="no">Cancelar</button><button id="yes">Eliminar</button></div></div><script>const{ipcRenderer}=require('electron');function finish(v){ipcRenderer.send('delete-dialog-result',v)}document.getElementById('no').onclick=()=>finish(false);document.getElementById('yes').onclick=()=>finish(true);</script></body></html>`;

        let finished = false;
        const finish = value => {
            if (finished) return;
            finished = true;
            if (!dialogWindow.isDestroyed()) dialogWindow.close();
            resolve(value === true);
        };

        ipcMain.once('delete-dialog-result', (resultEvent, value) => finish(value));
        dialogWindow.on('closed', () => finish(false));
        dialogWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    });

    return result;
});

ipcMain.handle('create-file', async (event, filename, content) => {
    try {
        const fullPath = path.join(dataPath, filename);
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(fullPath, content, 'utf8');
        return true;
    } catch (err) { return false; }
});

ipcMain.handle('delete-file', async (event, filename) => {
    try {
        const fullPath = path.join(dataPath, filename);
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
        return true;
    } catch (err) { return false; }
});

ipcMain.handle('read-file', async (event, relPath) => {
    try {
        const fullPath = path.join(dataPath, relPath);
        return fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : '';
    } catch (err) { return ''; }
});

ipcMain.handle('write-file', async (event, relPath, data) => {
    try {
        const fullPath = path.join(dataPath, relPath);
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(fullPath, data, 'utf8');
        return true;
    } catch (err) { return false; }
});

ipcMain.handle('save-image', async (event, filename, pngDataUrl) => {
    try {
        const base64Data = pngDataUrl.replace(/^data:image\/png;base64,/, '');
        const fullPath = path.join(dataPath, filename);
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(fullPath, Buffer.from(base64Data, 'base64'));
        return true;
    } catch (err) { return false; }
});

ipcMain.handle('reload-main-window', async () => {
    const main = BrowserWindow.getAllWindows().find(win => !win.isDestroyed() && win !== commandsWindow);
    if (main) main.reload();
    return true;
});

let mainWindow = null;
let liveSession = null;

function isMainFrame(event) {
    return event.sender === mainWindow?.webContents && event.senderFrame === event.sender.mainFrame;
}

ipcMain.handle('studio-queue-sammi-command', (event, name) => {
    if (!isMainFrame(event) || typeof name !== 'string' || !/^[a-zA-Z0-9_]+$/.test(name) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) return 'error';

    try {
        fs.mkdirSync(sammiDir, { recursive: true });
        fs.writeFileSync(path.join(sammiDir, `${name}.txt`), '', { flag: 'wx' });
        return 'queued';
    } catch (error) {
        if (error.code === 'EEXIST') return 'pending';
        console.error('[SAMMI] No se pudo crear la señal:', error);
        return 'error';
    }
});

ipcMain.handle('studio-open-commands', event => {
    if (isMainFrame(event)) openCommandsWindow();
});

ipcMain.handle('studio-windows-voices', event => {
    if (isMainFrame(event)) return shell.openExternal('ms-settings:speech');
});

ipcMain.handle('tiktok-live-connect', (event, username) => {
    if (isMainFrame(event)) {
        return liveSession.connect(username);
    }
    return { error: 'Conexión disponible desde la ventana principal.' };
});

ipcMain.handle('tiktok-live-disconnect', event => {
    if (isMainFrame(event)) {
        return liveSession.disconnect();
    }
});
let commandsWindow = null;

function openCommandsWindow() {
    if (commandsWindow && !commandsWindow.isDestroyed()) {
        commandsWindow.focus();
        return;
    }
    commandsWindow = new BrowserWindow(createWindowOptions('commands', mainWindow));
    commandsWindow.loadFile(path.join(uiPath, 'comandos.html'));
    commandsWindow.setMenu(null);
    attachWindowState('commands', commandsWindow);
    commandsWindow.on('closed', () => { commandsWindow = null; });
}

function createMainWindow() {
    mainWindow = new BrowserWindow(createWindowOptions('main'));
    const contents = mainWindow.webContents;
    contents.on('will-navigate', event => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
        if (/^https:\/\/www\.tiktok\.com\/@[a-zA-Z0-9_.]+$/.test(url)) {
            shell.openExternal(url).catch(error => console.error('[LINK]', error));
        }
        return { action: 'deny' };
    });
    const sendEvent = (event, data) => {
        if (!contents.isDestroyed()) contents.send('tiktok-live-event', { event, data });
    };
    const nodePath = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe');
    const session = isPackaged && fs.existsSync(nodePath)
        ? createNodeLiveSession(nodePath, sendEvent)
        : createLiveSession(sendEvent);
    liveSession = session;
    contents.on('did-start-loading', session.disconnect);
    contents.once('destroyed', session.disconnect);
    mainWindow.loadFile(path.join(publicDir, 'index.html'));
    attachWindowState('main', mainWindow);
}

app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createMainWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createMainWindow(); });
