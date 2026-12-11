import { BrowserWindow } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Janela mínima que aparece na hora em que o Electron fica pronto, enquanto o
// servidor local e a interface carregam. Sem rede, sem scripts da aplicação.
export function splashPage(logo) {
  return `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#141615;color:#f2f1ec;font:500 14px "Segoe UI Variable Text","Segoe UI",sans-serif;-webkit-user-select:none;user-select:none}
body{display:grid;place-items:center;border:1px solid #2b2f2d;box-sizing:border-box;border-radius:14px}
main{display:grid;justify-items:center;gap:18px;animation:in .45s cubic-bezier(.2,.8,.2,1) both}
img{width:108px;height:auto;box-sizing:border-box;padding:22px 14px;background:#1c1c1e;border-radius:24px;animation:bob 1.6s ease-in-out infinite}
p{margin:0;color:#a9aea9;letter-spacing:.01em}
.bar{width:132px;height:3px;border-radius:3px;background:#262a28;overflow:hidden}
.bar i{display:block;width:44%;height:100%;border-radius:3px;background:#8fd6a6;animation:run 1.15s ease-in-out infinite}
@keyframes in{from{opacity:0;transform:translateY(8px) scale(.97)}}
@keyframes bob{50%{transform:translateY(-6px)}}
@keyframes run{from{transform:translateX(-110%)}to{transform:translateX(240%)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style><main><img alt="" src="${logo}"><div class="bar"><i></i></div><p>Abrindo o Kito</p></main>`;
}

export function showSplash(root, icon) {
  let logo = '';
  try { logo = `data:image/png;base64,${readFileSync(join(root, 'public', 'kito-mark.png')).toString('base64')}`; }
  catch { /* sem logo: a barra de carregamento basta */ }
  const win = new BrowserWindow({
    width: 340, height: 300, frame: false, resizable: false, movable: false, minimizable: false,
    maximizable: false, fullscreenable: false, skipTaskbar: true, show: false, center: true,
    transparent: false, backgroundColor: '#141615', alwaysOnTop: true, icon,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false, javascript: true }
  });
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashPage(logo))}`).catch(() => {});
  return {
    close() { if (!win.isDestroyed()) win.close(); }
  };
}
