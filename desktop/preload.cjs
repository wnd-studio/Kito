const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wndPrefs', {
  all: () => ipcRenderer.sendSync('wnd:prefs-all'),
  set: (key, value) => ipcRenderer.send('wnd:prefs-set', key, value)
});

contextBridge.exposeInMainWorld('wndWindow', {
  minimize: () => ipcRenderer.send('wnd:window-control', 'minimize'),
  maximize: () => ipcRenderer.send('wnd:window-control', 'maximize'),
  close: () => ipcRenderer.send('wnd:window-control', 'close'),
  isMaximized: () => ipcRenderer.invoke('wnd:window-maximized'),
  openResumeFolder: () => ipcRenderer.invoke('wnd:open-resume-folder'),
  onMaximizedChange: callback => {
    const listener = (_event, maximized) => callback(Boolean(maximized));
    ipcRenderer.on('wnd:window-maximized', listener);
    return () => ipcRenderer.removeListener('wnd:window-maximized', listener);
  },
  startupStatus: () => ipcRenderer.invoke('wnd:startup-status'),
  reportProblem: () => ipcRenderer.invoke('wnd:report-problem'),
  showErrorLog: () => ipcRenderer.invoke('wnd:error-log-show'),
  checkUpdates: () => ipcRenderer.invoke('wnd:updates-check'),
  openUpdate: () => ipcRenderer.invoke('wnd:updates-open'),
  setStartup: enabled => ipcRenderer.invoke('wnd:startup-set', enabled)
});

contextBridge.exposeInMainWorld('wndCloud', {
  status: () => ipcRenderer.invoke('wnd:cloud-status'),
  signIn: provider => ipcRenderer.invoke('wnd:cloud-signin', provider),
  signOut: () => ipcRenderer.invoke('wnd:cloud-signout'),
  deleteAccount: () => ipcRenderer.invoke('wnd:cloud-delete-account'),
  cancel: () => ipcRenderer.invoke('wnd:cloud-cancel'),
  skip: () => ipcRenderer.invoke('wnd:cloud-skip'),
  backupStatus: () => ipcRenderer.invoke('wnd:cloud-backup-status'),
  backupSync: choice => ipcRenderer.invoke('wnd:cloud-backup-sync', choice),
  backupPassphrase: passphrase => ipcRenderer.invoke('wnd:cloud-backup-passphrase', passphrase),
  backupReset: () => ipcRenderer.invoke('wnd:cloud-backup-reset')
});

contextBridge.exposeInMainWorld('wndAssistant', {
  saveKey: key => ipcRenderer.invoke('wnd:ai-save', key),
  clearKey: () => ipcRenderer.invoke('wnd:ai-clear')
});

contextBridge.exposeInMainWorld('wndBank', {
  saveCredentials: (clientId, clientSecret) => ipcRenderer.invoke('wnd:bank-save', { clientId, clientSecret }),
  clearCredentials: () => ipcRenderer.invoke('wnd:bank-clear')
});
