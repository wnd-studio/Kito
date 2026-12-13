// "Iniciar com o Windows" podia continuar abrindo uma versão antiga baixada (por exemplo,
// Downloads\Kito.1.1.7.exe). Aqui só se lê a saída do "reg query"; quem grava é o main.mjs.
import { basename } from 'node:path';

export const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const STARTUP_NAMES = ['br.net.wnd.kito', 'br.net.wnd.central'];

// Devolve { name, path } da entrada do próprio Kito que aponta para outro executável.
export function staleStartupEntry(regOutput, currentExe, names = STARTUP_NAMES) {
  for (const line of String(regOutput || '').split(/\r?\n/)) {
    const match = line.match(/^\s+(\S.*?)\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/);
    if (!match || !names.includes(match[1])) continue;
    const path = match[2].match(/^"([^"]+)"/)?.[1] || match[2].match(/^(.+?\.exe)/i)?.[1];
    if (!path || !/^(kito|wnd)/i.test(basename(path.replaceAll('\\', '/')))) continue;
    if (path.toLowerCase() !== String(currentExe).toLowerCase()) return { name: match[1], path };
  }
  return null;
}
