// Electron wrapper: loads the built static site (dist/) or, with --dev-url, the Vite dev server.
const { app, BrowserWindow, shell, session } = require('electron');
const path = require('node:path');

const devUrlArg = process.argv.find((a) => a.startsWith('--dev-url='));
const devUrl = devUrlArg ? devUrlArg.slice('--dev-url='.length) : null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 480,
    minHeight: 400,
    backgroundColor: '#3b2a1a',
    title: 'Spudlike',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Open external links in the OS browser, never inside the game window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // §12.5: the window may only close after the game has saved and the save is flushed to disk.
  let saved = false;
  win.on('close', (e) => {
    if (saved) return;
    e.preventDefault();
    saveThen(win, () => {
      saved = true;
      win.close();
    });
  });
}

/** Ask the page to save, flush localStorage to disk, then continue (also on error/timeout). */
function saveThen(win, done) {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    done();
  };
  // Never trap the user: give up after 3 s if the page is hung.
  const timer = setTimeout(finish, 3000);
  win.webContents
    .executeJavaScript('typeof window.__spudlikeSave === "function" ? window.__spudlikeSave() : false', true)
    .catch((err) => console.error('save on close failed', err))
    .then(() => {
      try {
        session.defaultSession.flushStorageData();
      } catch (err) {
        console.error('flushStorageData failed', err);
      }
      clearTimeout(timer);
      finish();
    });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  // Windows are closed (and saved) via their 'close' handler; make sure storage is flushed.
  try {
    session.defaultSession.flushStorageData();
  } catch {
    /* ignore */
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
