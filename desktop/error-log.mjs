// Registro local de erros, para a pessoa anexar ao relatar um problema. Nada é enviado sozinho.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

const MAX_BYTES = 200_000;

// Endereços, e-mails, chaves e caminhos pessoais não entram no registro.
export function redact(value, home = '') {
  let text = String(value ?? '');
  if (home) text = text.split(home).join('~').split(home.replaceAll('\\', '/')).join('~');
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
    .replace(/\b(https?|wss?|file|mailto):[^\s'")]+/gi, '[endereço]')
    .replace(/(Bearer|apikey|token|secret|password|senha|key)(["'\s:=]+)[^\s"',}]+/gi, '$1$2[oculto]')
    .replace(/[A-Za-z0-9_\-]{24,}(\.[A-Za-z0-9_\-]+)*/g, '[oculto]')
    .slice(0, 600);
}

export function errorLine(kind, error, home = '') {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const where = String(error?.stack || '').split('\n').slice(1, 4).map(line => line.trim()).join(' | ');
  return `${new Date().toISOString()} ${kind} ${redact(message, home)}${where ? ` @ ${redact(where.replace(/file:\/\/\//g, ''), home)}` : ''}`;
}

export function appendError(file, kind, error, home = '') {
  try {
    mkdirSync(dirname(file), { recursive: true });
    try { if (statSync(file).size > MAX_BYTES) renameSync(file, `${file}.old`); } catch { /* ainda não existe */ }
    appendFileSync(file, `${errorLine(kind, error, home)}\n`, { mode: 0o600 });
  } catch { /* registrar erro nunca pode derrubar o app */ }
}
