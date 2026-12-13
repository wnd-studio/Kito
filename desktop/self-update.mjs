// Baixa a versão nova publicada no GitHub. Só a pedido da pessoa; nada é instalado sozinho.
export async function downloadUpdate() {
  const { default: updater } = await import('electron-updater');
  const { autoUpdater } = updater;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  const found = await autoUpdater.checkForUpdates();
  if (!found?.isUpdateAvailable) return null;
  await autoUpdater.downloadUpdate();
  return { version: found.updateInfo.version, install: () => autoUpdater.quitAndInstall(true, true) };
}
