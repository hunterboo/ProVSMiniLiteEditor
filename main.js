const { app, BrowserWindow, ipcMain, session, Menu } = require('electron');
const fs = require('fs');
const path = require('path');

// Un seul dossier pour tout : %APPDATA%/ProVS Mini Editor Lite (presets JSON lus par le device Max, copie de securite, donnees Chromium)
const DATA_DIR = path.join(app.getPath('appData'), 'ProVS Mini Editor Lite');
const JSON_FILE = path.join(DATA_DIR, 'ProVSPresets.json');
app.setPath('userData', DATA_DIR);
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* sans gravite */ }
let wroteOnce = false;

function createWindow() {
  const win = new BrowserWindow({
    width: 1300, height: 860, minWidth: 980, minHeight: 640, backgroundColor: '#1b1f27',
    title: 'ProVS Mini Editor Lite',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  // Web MIDI (SysEx compris) autorise sans fenetre de confirmation
  const ok = p => p === 'midi' || p === 'midiSysex';
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(ok(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => ok(perm));

  ipcMain.handle('store:read', () => {
    try { return { ok: true, text: fs.readFileSync(JSON_FILE, 'utf8'), path: JSON_FILE }; }
    catch (e) { return { ok: false, path: JSON_FILE }; }
  });
  ipcMain.handle('store:write', (_e, text) => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (fs.existsSync(JSON_FILE) && !wroteOnce) fs.copyFileSync(JSON_FILE, path.join(DATA_DIR, 'ProVSPresets.bak.json'));
      wroteOnce = true; fs.writeFileSync(JSON_FILE, text, 'utf8'); return { ok: true, path: JSON_FILE };
    } catch (e) { return { ok: false, error: String(e), path: JSON_FILE }; }
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
