// Garante que o executável leva todo módulo que o app importa. Um arquivo novo fora
// de "build.files" no package.json só quebra no app instalado, não no npm run desktop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function packaged(file) {
  const path = relative(root, file).replace(/\\/g, '/');
  return pkg.build.files.some(pattern => pattern.endsWith('/**/*')
    ? path.startsWith(pattern.slice(0, -4))
    : path === pattern);
}

test('todo módulo importado pelo aplicativo está em build.files', () => {
  const pending = [join(root, 'desktop', 'main.mjs')];
  const seen = new Set();
  const missing = [];
  while (pending.length) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!packaged(file)) missing.push(relative(root, file));
    const source = readFileSync(file, 'utf8');
    for (const [, spec] of source.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = resolve(dirname(file), spec);
      if (existsSync(target) && /\.(?:mjs|cjs|js)$/.test(target)) pending.push(target);
    }
  }
  assert.deepEqual(missing, [], `Adicione em package.json → build.files: ${missing.join(', ')}`);
});
