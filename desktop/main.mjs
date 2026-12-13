import { app, BrowserWindow, dialog, ipcMain, shell, safeStorage, Notification, Tray, Menu, session } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { release } from 'node:os';
import { checkLatestRelease } from './update-check.mjs';
import { downloadUpdate } from './self-update.mjs';
import { execFile } from 'node:child_process';
import { RUN_KEY, STARTUP_NAMES, staleStartupEntry } from './startup-repair.mjs';
import { appendError } from './error-log.mjs';

const projectRoot = resolve(import.meta.dirname, '..');
const isolatedTestData = process.env.WND_TEST_USER_DATA_DIR
  ? resolve(process.env.WND_TEST_USER_DATA_DIR)
  : null;
let legacyProfileName = null;
if (isolatedTestData) {
  mkdirSync(isolatedTestData, { recursive: true });
  app.setPath('userData', isolatedTestData);
} else {
  // Mantém a base e as credenciais no perfil anterior ao rebranding.
  const appData = app.getPath('appData');
  const legacyNames = ['WND Central', 'wnd-vagas'];
  const existing = legacyNames.find(name => {
    const dir = join(appData, name);
    return ['data/vagas.sqlite', 'gmail-credentials.bin', 'pluggy-credentials.bin', 'startup-configured']
      .some(file => existsSync(join(dir, file)));
  });
  legacyProfileName = existing || null;
  const userData = join(appData, existing || 'Kito');
  mkdirSync(userData, { recursive: true });
  app.setPath('userData', userData);
}
const hasSingleInstance = app.requestSingleInstanceLock();
const errorLogFile = () => join(app.getPath('userData'), 'erros.log');
const logError = (kind, error) => appendError(errorLogFile(), kind, error, app.getPath('home'));
process.on('uncaughtExceptionMonitor', error => logError('processo', error));
process.on('unhandledRejection', error => { console.error(error); logError('promessa', error); });
app.on('render-process-gone', (_event, _contents, details) => logError('janela', `processo encerrado: ${details.reason}`));
app.on('web-contents-created', (_event, contents) => {
  contents.on('console-message', event => { if (event.level === 'error') logError('tela', event.message); });
});
// Mica (material translúcido do Windows 11) só a partir do build 22621.
// Em sistemas anteriores, a janela mantém o fundo sólido.
function micaSupported() {
  if (process.platform !== 'win32' || process.env.KITO_DISABLE_MICA === '1') return false;
  const build = Number(release().split('.')[2]);
  return Number.isInteger(build) && build >= 22621;
}
const useMica = micaSupported();
let mainWindow;
let localServer;
let pluggyCredentials = null;
let tray;
let bootShownAt = 0;
let quitting = false;
let jobNotificationTimer;
let automationTimer;
let automationStartupTimer;
let bankSyncTimer;
let bankStartupTimer;
let lastBankSyncAttempt = 0;
const notificationsInFlight = new Map();
const startupExecutable = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;

function showMainWindow(view = '') {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  // Voltando da bandeja, a abertura passa de novo por cima do app, que já está pronto.
  if (!mainWindow.isVisible()) mainWindow.webContents.executeJavaScript('window.kitoActor?.replay(); 0').catch(() => {});
  mainWindow.show();
  mainWindow.focus();
  if (view) mainWindow.webContents.executeJavaScript(`location.hash = '#${view}'`).catch(() => {});
}

// Identidade no Windows (nome e ícone na barra de tarefas e nas notificações).
// O Windows associa a janela ao atalho do Menu Iniciar que tem o mesmo
// AppUserModelId. O ID antigo (br.net.wnd.central) também está em atalhos do
// WND Central e do Electron de desenvolvimento, e o Windows exibia "Electron".
// Por isso o Kito usa um ID só dele e mantém o próprio atalho atualizado.
const APP_USER_MODEL_ID = app.isPackaged ? 'br.net.wnd.kito' : 'br.net.wnd.kito.dev';
const APP_DISPLAY_NAME = app.isPackaged ? 'Kito' : 'Kito (dev)';
const devIconPath = join(projectRoot, 'desktop', 'app-icon.ico');

function windowsAppDetails() {
  // Empacotado, o ícone vem do próprio executável (o .ico dentro do asar não é
  // legível pelo Windows). No portátil, startupExecutable é o .exe original,
  // não a cópia temporária extraída.
  return app.isPackaged
    ? { appId:APP_USER_MODEL_ID, appIconPath:startupExecutable, appIconIndex:0,
        relaunchCommand:`"${startupExecutable}"`, relaunchDisplayName:APP_DISPLAY_NAME }
    : { appId:APP_USER_MODEL_ID, appIconPath:devIconPath, appIconIndex:0,
        relaunchCommand:`"${process.execPath}" "${projectRoot}"`, relaunchDisplayName:APP_DISPLAY_NAME };
}

function ensureStartMenuShortcut() {
  if (process.platform !== 'win32' || !app.isPackaged || isolatedTestData) return;
  const path = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Kito.lnk');
  const wanted = { target:startupExecutable, args:'', icon:startupExecutable, iconIndex:0,
    appUserModelId:APP_USER_MODEL_ID, description:'Kito · seu dia, num lugar só' };
  if (existsSync(path)) {
    try {
      const current = shell.readShortcutLink(path);
      if (current.target === wanted.target && current.appUserModelId === wanted.appUserModelId
        && current.icon === wanted.icon && !current.args) return;
    } catch { /* atalho ilegível: recria abaixo */ }
  }
  if (!shell.writeShortcutLink(path, 'create', wanted)) console.error('Não foi possível criar o atalho do Kito no Menu Iniciar.');
}

function loginSettings() {
  const supported = process.platform === 'win32' && app.isPackaged && !isolatedTestData;
  return { supported, enabled: supported && app.getLoginItemSettings({
    path:startupExecutable, args:['--hidden']
  }).openAtLogin };
}

function setLoginEnabled(enabled) {
  if (!loginSettings().supported) throw Error('Inicialização automática disponível no aplicativo Windows instalado.');
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path:startupExecutable, args:['--hidden'] });
  updateTrayMenu();
  return loginSettings();
}

// Só a cópia instalada conserta o início automático: testes, desenvolvimento e o portátil não mexem no registro.
function repairStartupTarget() {
  if (!loginSettings().supported || process.env.PORTABLE_EXECUTABLE_FILE || !process.env.LOCALAPPDATA) return;
  if (startupExecutable.toLowerCase() !== join(process.env.LOCALAPPDATA, 'Programs', 'Kito', 'Kito.exe').toLowerCase()) return;
  for (const name of STARTUP_NAMES) {
    execFile('reg', ['query', RUN_KEY, '/v', name], { windowsHide: true }, (error, output) => {
      const stale = !error && staleStartupEntry(output, startupExecutable);
      if (!stale) return;
      if (stale.name !== APP_USER_MODEL_ID) app.setLoginItemSettings({ openAtLogin: false, name: stale.name });
      app.setLoginItemSettings({ openAtLogin: true, path: startupExecutable, args: ['--hidden'] });
      updateTrayMenu();
    });
  }
}

function initializeStartup() {
  if (!loginSettings().supported) return;
  repairStartupTarget();
  const marker = join(app.getPath('userData'), 'startup-configured');
  if (existsSync(marker)) return;
  // Novas instalações respeitam a escolha do usuário. Instalações anteriores
  // já possuem o marcador, portanto mantêm a preferência registrada no Windows.
  writeFileSync(marker, 'configured\n', { mode: 0o600 });
}

function updateTrayMenu() {
  if (!tray) return;
  const startup = loginSettings();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label:'Abrir Kito', click:() => showMainWindow() },
    { label:'Iniciar com o Windows', type:'checkbox', checked:startup.enabled, enabled:startup.supported,
      click:item => setLoginEnabled(item.checked) },
    { type:'separator' },
    { label:'Encerrar Kito', click:() => app.quit() }
  ]));
}

function createTray() {
  try {
    tray = new Tray(join(projectRoot, 'desktop', 'app-icon.ico'));
    tray.setToolTip('Kito · seu dia, num lugar só');
    tray.on('double-click', () => showMainWindow());
    updateTrayMenu();
  } catch (error) {
    console.error(`Não foi possível iniciar a bandeja: ${error.message}`);
    tray = null;
  }
}

async function notifyNewJobs() {
  if (isolatedTestData || !Notification.isSupported()) return;
  // Durante uma busca, espera o fim: a busca automática mostra um aviso resumido.
  const { isSearchRunning } = await import('../job-search.mjs');
  if (isSearchRunning()) return;
  const { desktopNotifications, markDesktopNotified } = await import('../core.mjs');
  for (const job of desktopNotifications(4)) {
    const previousAttempt = notificationsInFlight.get(job.id);
    if (previousAttempt && Date.now() - previousAttempt < 15 * 60000) continue;
    notificationsInFlight.set(job.id, Date.now());
    const notification = new Notification({
      title:`Nova vaga · ${job.company}`,
      body:job.title,
      silent:false
    });
    const acknowledge = () => {
      notificationsInFlight.delete(job.id);
      try { markDesktopNotified(job.id); }
      catch(error) { console.error(`Aviso de vaga: ${error.message}`); }
    };
    notification.once('show', acknowledge);
    notification.on('click', () => { acknowledge(); showMainWindow('vagas'); });
    notification.once('failed', (_,error) => {
      notificationsInFlight.delete(job.id);
      console.error(`Notificação Windows: ${error}`);
    });
    try { notification.show(); }
    catch(error) { notificationsInFlight.delete(job.id); console.error(`Notificação Windows: ${error.message}`); }
  }
}

// Busca diária de vagas e lembretes da rotina (regras em automation.mjs).
function showAutomationNotification({ title, body, view }) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title, body, silent: false });
  notification.on('click', () => showMainWindow(view));
  notification.once('failed', (_, error) => console.error(`Notificação Windows: ${error}`));
  try { notification.show(); }
  catch (error) { console.error(`Notificação Windows: ${error.message}`); }
}

async function runAutomation() {
  if (isolatedTestData) return;
  const { automationTick } = await import('../automation.mjs');
  const result = await automationTick({ notify: showAutomationNotification });
  // A janela aberta mostra as vagas novas sem precisar recarregar.
  if (result?.search?.added && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.executeJavaScript('window.dispatchEvent(new Event("kito:refresh"))').catch(() => {});
  }
}

async function syncBanksIfDue() {
  if (isolatedTestData || Date.now() - lastBankSyncAttempt < 6 * 3600000) return;
  const { bankSnapshot, syncBanking } = await import('../banking.mjs');
  const snapshot = bankSnapshot();
  if (!snapshot.configured || !snapshot.items?.length) return;
  const fresh = snapshot.items.every(item => item.last_synced_at && !item.last_error &&
    Date.now() - Date.parse(item.last_synced_at) < 24 * 3600000);
  if (fresh) return;
  lastBankSyncAttempt = Date.now();
  try { await syncBanking(); }
  catch(error) { console.error(`Sincronização automática Pluggy: ${error.message}`); }
}

function credentialsFile() {
  return join(app.getPath('userData'), 'pluggy-credentials.bin');
}

function loadPluggyCredentials() {
  if (!existsSync(credentialsFile()) || !safeStorage.isEncryptionAvailable()) return null;
  try {
    const decoded = JSON.parse(safeStorage.decryptString(readFileSync(credentialsFile())));
    if (typeof decoded.clientId !== 'string' || typeof decoded.clientSecret !== 'string') return null;
    return decoded;
  } catch {
    return null;
  }
}

function savePluggyCredentials(credentials) {
  if (!safeStorage.isEncryptionAvailable()) throw Error('A proteção de credenciais do Windows está indisponível.');
  const file = credentialsFile();
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(credentials)), { mode: 0o600 });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function groqKeyFile() {
  return join(app.getPath('userData'), 'groq-credentials.bin');
}

function loadGroqKey() {
  if (!existsSync(groqKeyFile()) || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(readFileSync(groqKeyFile()));
  } catch {
    return null;
  }
}

function saveGroqKey(key) {
  if (!safeStorage.isEncryptionAvailable()) throw Error('A proteção de credenciais do Windows está indisponível.');
  const file = groqKeyFile();
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, safeStorage.encryptString(key), { mode: 0o600 });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

// Fica em arquivo: o servidor local usa uma porta nova a cada abertura, e o localStorage se perde com ela.
const loginSkippedFile = () => join(app.getPath('userData'), 'login-skipped');

function cloudSessionFile() {
  return join(app.getPath('userData'), 'cloud-session.bin');
}

function readCloudSession() {
  if (!existsSync(cloudSessionFile()) || !safeStorage.isEncryptionAvailable()) return null;
  try { return JSON.parse(safeStorage.decryptString(readFileSync(cloudSessionFile()))); } catch { return null; }
}

function writeCloudSession(value) {
  const file = cloudSessionFile();
  if (!value) return rmSync(file, { force: true });
  if (!safeStorage.isEncryptionAvailable()) throw Error('A proteção de credenciais do Windows está indisponível.');
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600 });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

// Chave derivada da senha da cópia: guardada só neste computador.
function cloudVaultFile() {
  return join(app.getPath('userData'), 'cloud-vault.bin');
}

function readCloudVault() {
  if (!existsSync(cloudVaultFile()) || !safeStorage.isEncryptionAvailable()) return null;
  try { return JSON.parse(safeStorage.decryptString(readFileSync(cloudVaultFile()))); } catch { return null; }
}

function writeCloudVault(value) {
  if (!value) return rmSync(cloudVaultFile(), { force: true });
  if (!safeStorage.isEncryptionAvailable()) throw Error('A proteção de credenciais do Windows está indisponível.');
  mkdirSync(dirname(cloudVaultFile()), { recursive: true });
  writeFileSync(cloudVaultFile(), safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600 });
}

function gmailCredentialsFile() {
  return join(app.getPath('userData'), 'gmail-credentials.bin');
}

function loadGmailCredentials() {
  if (!existsSync(gmailCredentialsFile())) return {};
  if (!safeStorage.isEncryptionAvailable()) throw Error('A proteção de credenciais do Windows está indisponível.');
  try {
    const settings = JSON.parse(safeStorage.decryptString(readFileSync(gmailCredentialsFile())));
    return settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
  } catch {
    throw Error('Não foi possível ler a conexão Gmail protegida pelo Windows.');
  }
}

function saveGmailCredentials(settings) {
  if (!safeStorage.isEncryptionAvailable()) throw Error('A proteção de credenciais do Windows está indisponível.');
  const file = gmailCredentialsFile();
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(settings)), { mode: 0o600 });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function notifyRecruiterReply({ company, title, from }) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    title: `${company || 'Recrutador'} respondeu`,
    body: `${title || 'Candidatura'} · ${from || 'Nova mensagem'}`,
    silent: false
  });
  notification.on('click', () => {
    showMainWindow('correio');
  });
  notification.show();
}

if (!hasSingleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());
}

function configureStorage() {
  if (isolatedTestData) {
    process.env.VAGAS_DB_PATH = join(isolatedTestData, 'data', 'vagas.sqlite');
    process.env.VAGAS_OUTBOX_PATH = join(isolatedTestData, 'outbox');
    process.env.VAGAS_PORT = '0';
    process.env.VAGAS_DESKTOP = '1';
    process.env.KITO_RESUME_DIR = join(isolatedTestData, 'curriculos');
    return;
  }
  process.env.KITO_RESUME_DIR ||= join(app.getPath('documents'), 'Kito', 'Curriculos');
  // Em desenvolvimento, mantém o banco do projeto. Em instalações novas,
  // mantém os dados no perfil do Windows, independente da pasta de instalação.
  // Preserva a localização legada para instalações que já criaram o marcador.
  const projectDatabase = join(projectRoot, 'data', 'vagas.sqlite');
  const desktopDatabase = join(app.getPath('desktop'), 'Vagas', 'data', 'vagas.sqlite');
  const standaloneDatabase = join(app.getPath('userData'), 'data', 'vagas.sqlite');
  const usedLegacyStorage = existsSync(join(app.getPath('userData'), 'startup-configured'));
  const legacyDatabase = [projectDatabase, desktopDatabase].find(existsSync);
  const database = !app.isPackaged ? projectDatabase
    : existsSync(standaloneDatabase) ? standaloneDatabase
    : usedLegacyStorage && legacyDatabase ? legacyDatabase : standaloneDatabase;

  process.env.VAGAS_DB_PATH = database;
  // Perfis anteriores ao rebranding podem herdar o filtro antigo de vagas, uma única vez.
  if (legacyProfileName || (app.isPackaged && database === legacyDatabase)) process.env.KITO_LEGACY_PROFILE = '1';
  process.env.VAGAS_OUTBOX_PATH = database === standaloneDatabase
    ? join(app.getPath('userData'), 'outbox')
    : join(dirname(dirname(database)), 'outbox');
  process.env.VAGAS_PORT = '0';
  process.env.VAGAS_DESKTOP = '1';
}

function openExternal(url) {
  try {
    const target = new URL(url);
    // mailto: abre o app de e-mail da pessoa com a mensagem pronta.
    if (['https:', 'http:', 'mailto:'].includes(target.protocol)) {
      shell.openExternal(target.toString()).catch(() => {});
    }
  } catch {
    // URLs inválidas permanecem bloqueadas.
  }
}

// A janela aparece antes de tudo: banco, servidor e interface carregam por trás da primeira tela.
async function openMainWindow() {
  const hidden = process.argv.includes('--hidden');
  registerPreferences();
  createWindow();
  if (hidden || (isolatedTestData && !process.env.KITO_TEST_SPLASH)) return;
  try {
    await mainWindow.loadFile(join(import.meta.dirname, 'boot.html'));
    mainWindow.show();
    bootShownAt = Date.now();
  } catch (error) { logError('abertura', error); }
}

const senderIsApp = event => mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;
const preferencesFile = () => join(app.getPath('userData'), 'preferences.json');
const readPreferences = () => {
  try { return JSON.parse(readFileSync(preferencesFile(), 'utf8')) || {}; } catch { return {}; }
};
const writePreferences = values => {
  const temporary = `${preferencesFile()}.tmp`;
  writeFileSync(temporary, JSON.stringify(values));
  renameSync(temporary, preferencesFile());
};
// Registradas antes da janela: a primeira tela já lê o tema.
function registerPreferences() {
  ipcMain.on('wnd:prefs-all', event => { event.returnValue = senderIsApp(event) ? readPreferences() : {}; });
  ipcMain.on('wnd:prefs-set', (event, key, value) => {
    if (!senderIsApp(event) || !/^kito\.\w{1,40}$/.test(key) || typeof value !== 'string' || value.length > 100000) return;
    try {
      writePreferences({ ...readPreferences(), [key]: value });
    } catch (error) { console.error(`Preferências: ${error.message}`); }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    center: true,
    show: false,
    title: 'Kito',
    icon: join(projectRoot, 'desktop', 'app-icon.png'),
    backgroundColor: useMica ? '#00000000' : '#141615',
    ...(useMica ? { backgroundMaterial: 'mica' } : {}),
    autoHideMenuBar: true,
    frame: false,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged
    }
  });
  if (process.platform === 'win32') mainWindow.setAppDetails(windowsAppDetails());
  const syncMaximized = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('wnd:window-maximized', mainWindow.isMaximized());
    }
  };
  mainWindow.on('maximize', syncMaximized);
  mainWindow.on('unmaximize', syncMaximized);
  mainWindow.on('close', event => {
    if (!quitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

async function createDesktopWindow() {
  await openMainWindow();
  configureStorage();
  const { setPluggyCredentialsProvider } = await import('../pluggy.mjs');
  pluggyCredentials = loadPluggyCredentials();
  const refreshPluggyProvider = () => setPluggyCredentialsProvider(() => pluggyCredentials || {
    clientId: process.env.PLUGGY_CLIENT_ID,
    clientSecret: process.env.PLUGGY_CLIENT_SECRET
  });
  refreshPluggyProvider();

  ipcMain.handle('wnd:updates-check', async event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return checkLatestRelease(app.getVersion());
  });
  let updating = null;
  const openDownloads = () => shell.openExternal('https://github.com/wnd-studio/Kito/releases/latest');
  // Instalado: baixa e pergunta antes de reiniciar. Portátil, desenvolvimento ou falha: abre a página.
  async function selfUpdate() {
    if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return openDownloads();
    let update;
    try { update = await downloadUpdate(); }
    catch (error) { logError('atualização', error); return openDownloads(); }
    if (!update) return openDownloads();
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'info', buttons: ['Reiniciar e atualizar', 'Depois'], defaultId: 0, cancelId: 1,
      message: `Kito ${update.version} pronto para instalar`,
      detail: 'O app fecha, atualiza e abre de novo. Seus dados continuam.'
    });
    if (response === 0) update.install();
  }
  ipcMain.handle('wnd:updates-open', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    updating ||= selfUpdate().finally(() => { updating = null; });
    return updating;
  });
  ipcMain.handle('wnd:report-problem', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    // Só versão e sistema vão preenchidos; o resto a pessoa escreve e revisa antes de publicar.
    const body = `**O que aconteceu?**\n\n\n**O que você esperava?**\n\n\n---\nKito ${app.getVersion()} · Windows ${release()}\n_Esta página é pública: não escreva senhas, e-mails nem dados do banco._`;
    return shell.openExternal(`https://github.com/wnd-studio/Kito/issues/new?${new URLSearchParams({ title: 'Problema no Kito', body })}`);
  });
  ipcMain.handle('wnd:error-log-show', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    if (!existsSync(errorLogFile())) return false;
    shell.showItemInFolder(errorLogFile());
    return true;
  });
  ipcMain.handle('wnd:startup-status', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return loginSettings();
  });
  ipcMain.handle('wnd:startup-set', (event, enabled) => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    if (typeof enabled !== 'boolean') throw Error('Preferência inválida.');
    return setLoginEnabled(enabled);
  });
  const { setGroqKeyProvider, validateGroqKey } = await import('../finance-assistant.mjs');
  let groqKey = loadGroqKey();
  setGroqKeyProvider(() => groqKey || process.env.GROQ_API_KEY);
  const { createCloudAuth } = await import('../cloud.mjs');
  const cloudAuth = createCloudAuth({ readSession: readCloudSession, writeSession: writeCloudSession, openBrowser: url => shell.openExternal(url) });
  const { createCloudBackup } = await import('../cloud-backup.mjs');
  // Tudo que precisa voltar num computador novo além do banco e dos currículos.
  const cloudBackup = createCloudBackup({
    auth: cloudAuth,
    vault: { read: readCloudVault, write: writeCloudVault },
    secrets: {
      pluggy: {
        read: () => pluggyCredentials,
        write: value => {
          const credentials = { clientId: value.clientId, clientSecret: value.clientSecret };
          savePluggyCredentials(credentials); pluggyCredentials = credentials; refreshPluggyProvider();
        }
      },
      groq: { read: () => groqKey, write: value => { saveGroqKey(value); groqKey = value; } },
      gmail: { read: loadGmailCredentials, write: saveGmailCredentials },
      prefs: { read: readPreferences, write: writePreferences },
      startup: { read: () => loginSettings().enabled, write: () => { if (loginSettings().supported) setLoginEnabled(true); } }
    }
  });
  let cloudTimer = null;
  const syncCloudSoon = () => { clearTimeout(cloudTimer); cloudTimer = setTimeout(() => cloudBackup.sync().catch(() => {}), 2000); };
  const syncCloud = () => cloudBackup.sync().catch(error => console.error(`Cópia na conta: ${error.message}`));
  if (!isolatedTestData) {
    setTimeout(syncCloud, 8000);
    setInterval(syncCloud, 60000);
  }
  ipcMain.handle('wnd:cloud-backup-status', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return cloudBackup.status();
  });
  ipcMain.handle('wnd:cloud-backup-sync', (event, choice) => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return cloudBackup.sync(['cloud', 'local'].includes(choice) ? choice : undefined);
  });
  ipcMain.handle('wnd:cloud-backup-passphrase', (event, passphrase) => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return cloudBackup.setPassphrase(passphrase);
  });
  ipcMain.handle('wnd:cloud-backup-reset', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return cloudBackup.reset();
  });
  ipcMain.handle('wnd:open-resume-folder', async event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    const { resumeFolder } = await import('../core.mjs');
    return shell.openPath(resumeFolder());
  });
  ipcMain.handle('wnd:cloud-status', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    return { ...cloudAuth.status(), skipped: existsSync(loginSkippedFile()) };
  });
  ipcMain.handle('wnd:cloud-skip', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    writeFileSync(loginSkippedFile(), '1');
  });
  ipcMain.handle('wnd:cloud-signin', async (event, provider) => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    const result = await cloudAuth.signIn(provider);
    // Antes de responder: num computador novo, os dados voltam antes da entrevista inicial.
    result.backup = await cloudBackup.sync().catch(error => ({ error: error.message }));
    if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); }
    return result;
  });
  ipcMain.handle('wnd:cloud-delete-account', async event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    const result = await cloudAuth.deleteAccount();
    writeCloudVault(null);
    return result;
  });
  ipcMain.handle('wnd:cloud-signout', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    cloudBackup.forget();
    return cloudAuth.signOut();
  });
  ipcMain.handle('wnd:cloud-cancel', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    cloudAuth.cancel();
    return cloudAuth.status();
  });
  ipcMain.handle('wnd:ai-save', async (event, key) => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    const valid = await validateGroqKey(key);
    saveGroqKey(valid);
    groqKey = valid;
    syncCloudSoon();
    return { configured: true };
  });
  ipcMain.handle('wnd:ai-clear', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    rmSync(groqKeyFile(), { force: true });
    groqKey = null;
    syncCloudSoon();
    return { configured: Boolean(process.env.GROQ_API_KEY) };
  });
  ipcMain.handle('wnd:bank-save', (event, data) => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    const clientId = typeof data?.clientId === 'string' ? data.clientId.trim() : '';
    const clientSecret = typeof data?.clientSecret === 'string' ? data.clientSecret.trim() : '';
    if (!clientId || !clientSecret || clientId.length > 200 || clientSecret.length > 500) {
      throw Error('Informe o Client ID e o Client Secret da aplicação Pluggy.');
    }
    savePluggyCredentials({ clientId, clientSecret });
    pluggyCredentials = { clientId, clientSecret };
    refreshPluggyProvider();
    cloudBackup.sync().catch(() => {});
    return { configured: true };
  });
  ipcMain.handle('wnd:bank-clear', event => {
    if (!senderIsApp(event)) throw Error('Origem inválida.');
    rmSync(credentialsFile(), { force: true });
    pluggyCredentials = null;
    refreshPluggyProvider();
    cloudBackup.sync().catch(() => {});
    return { configured: Boolean(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET) };
  });
  process.env.KITO_MICA = useMica ? '1' : '0';
  const backend = await import('../server.mjs');
  const { GmailService } = await import('../gmail.mjs');
  backend.setGmailService(new GmailService({
    readSettings: loadGmailCredentials,
    writeSettings: settings => { saveGmailCredentials(settings); syncCloudSoon(); },
    openBrowser: url => shell.openExternal(url)
  }), notifyRecruiterReply);
  localServer = backend.server;
  const localUrl = await backend.serverReady;
  const localOrigin = new URL(localUrl).origin;
  // Sincronização com o celular: só abre a porta na rede local se já existir uma conta.
  import('../sync.mjs').then(sync => sync.startSyncServer()).catch(error => console.error('Kito: sincronização', error));
  // O segredo de sessão vai só nas requisições da janela para o servidor local.
  // Não usamos cookie: cookies não distinguem portas e vazariam para outros serviços em 127.0.0.1.
  const sessionToken = backend.sessionToken;
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    let sameOrigin = false;
    try { sameOrigin = new URL(details.url).origin === localOrigin; } catch { sameOrigin = false; }
    const requestHeaders = { ...details.requestHeaders };
    if (sameOrigin) requestHeaders['x-kito-session'] = sessionToken;
    else delete requestHeaders['x-kito-session'];
    callback({ requestHeaders });
  });
  // Nenhuma página pode pedir câmera, microfone, localização etc. Só avisos e escrever
  // texto copiado (botões "Copiar" e aprovação de candidatura); ler a área de transferência não.
  const allowed = new Set(['notifications', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowed.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => allowed.has(permission));

  // Fechada durante a abertura: não recria.
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).origin !== localOrigin) openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (URL.canParse(url) && new URL(url).origin === localOrigin) return;
    event.preventDefault();
    openExternal(url);
  });
  // Sem a primeira tela (bandeja ou teste), a janela aparece quando o app estiver desenhado.
  if (!process.argv.includes('--hidden')) mainWindow.once('ready-to-show', () => mainWindow?.show());
  // Deixa o Kito terminar de pousar antes de trocar de página (a entrada dura uns 0,8 s).
  const landing = 700 - (Date.now() - bootShownAt);
  if (landing > 0) await new Promise(done => setTimeout(done, landing));
  if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(localUrl);
}

if (hasSingleInstance) {
  ipcMain.on('wnd:window-control', (event, action) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    if (action === 'minimize') mainWindow.minimize();
    if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
    if (action === 'close') mainWindow.close();
  });
  ipcMain.handle('wnd:window-maximized', event => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return false;
    return mainWindow.isMaximized();
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_USER_MODEL_ID);
    try { ensureStartMenuShortcut(); }
    catch (error) { console.error(`Atalho do Menu Iniciar: ${error.message}`); }
    await createDesktopWindow();
    try { initializeStartup(); }
    catch (error) { console.error(`Inicialização com Windows: ${error.message}`); }
    createTray();
    await notifyNewJobs();
    jobNotificationTimer = setInterval(() => {
      notifyNewJobs().catch(error => console.error(`Notificação de vaga: ${error.message}`));
    }, 45000);
    if (!isolatedTestData) {
      const tick = () => runAutomation().catch(error => console.error(`Automação: ${error.message}`));
      // Primeira verificação logo após abrir: se o PC estava desligado às 7h, busca agora.
      automationStartupTimer = setTimeout(tick, 15000);
      automationTimer = setInterval(tick, 30000);
      bankStartupTimer = setTimeout(() => syncBanksIfDue().catch(error =>
        console.error(`Sincronização bancária: ${error.message}`)), 30000);
      bankSyncTimer = setInterval(() => syncBanksIfDue().catch(error =>
        console.error(`Sincronização bancária: ${error.message}`)), 3600000);
    }
  }).catch(error => {
    dialog.showErrorBox('Não foi possível iniciar o Kito', error.message);
    app.quit();
  });
  app.on('activate', () => showMainWindow());
  app.on('window-all-closed', () => { if (!tray) app.quit(); });
  app.on('before-quit', () => {
    quitting = true;
    clearInterval(jobNotificationTimer);
    clearTimeout(automationStartupTimer);
    clearInterval(automationTimer);
    clearTimeout(bankStartupTimer);
    clearInterval(bankSyncTimer);
    localServer?.close();
  });
}
