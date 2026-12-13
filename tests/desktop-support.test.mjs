import { test } from 'node:test';
import assert from 'node:assert/strict';
import { staleStartupEntry } from '../desktop/startup-repair.mjs';
import { redact, errorLine } from '../desktop/error-log.mjs';

const atual = 'C:\\Users\\Ana\\AppData\\Local\\Programs\\Kito\\Kito.exe';
const saida = entrada => `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n    ${entrada}\r\n\r\n`;

test('início automático antigo do Kito é reconhecido e o resto é ignorado', () => {
  const velho = staleStartupEntry(saida('br.net.wnd.kito    REG_SZ    "C:\\Users\\Ana\\Downloads\\Kito.1.1.7.exe" --hidden'), atual);
  assert.deepEqual(velho, { name: 'br.net.wnd.kito', path: 'C:\\Users\\Ana\\Downloads\\Kito.1.1.7.exe' });
  assert.equal(staleStartupEntry(saida(`br.net.wnd.kito    REG_SZ    "${atual}" --hidden`), atual), null);
  assert.equal(staleStartupEntry(saida('OutroApp    REG_SZ    "C:\\Kito.exe"'), atual), null);
  assert.equal(staleStartupEntry(saida('br.net.wnd.kito    REG_SZ    "C:\\Ferramentas\\outro.exe"'), atual), null);
});

test('registro de erros esconde e-mail, chave, endereço e pasta pessoal', () => {
  const texto = redact('Falha de ana@exemplo.com em https://x.supabase.co/rest?apikey=abc token: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura C:\\Users\\Ana\\kito', 'C:\\Users\\Ana');
  assert.doesNotMatch(texto, /ana@|supabase|eyJ|Users\\Ana/);
  assert.match(texto, /~\\kito/);
  const linha = errorLine('main', new Error('client_secret=abc123 recusado'));
  assert.doesNotMatch(linha, /abc123/);
});
