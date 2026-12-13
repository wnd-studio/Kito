// Cópia cifrada da conta: a senha da cópia vira uma chave aqui no aparelho (PBKDF2-SHA256)
// e os dados sobem cifrados (AES-256-GCM). Nem a senha nem a chave saem do aparelho.
// Usado pelo PC (cloud-backup.mjs) e pelo celular (mobile/src/backup.js): só WebCrypto.
export const ITERATIONS = 600000;
export const MIN_PASSPHRASE = 8;
export const WRONG_PASSPHRASE = 'Senha da cópia incorreta.';

const FORMAT = 'kito-enc';
const bytesToText = bytes => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
const textToBytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export const isSealed = data => data?.format === FORMAT;

export function checkPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE) throw Error(`Use pelo menos ${MIN_PASSPHRASE} caracteres.`);
  if (passphrase.length > 200) throw Error('Use até 200 caracteres.');
}

// Sem salt, cria um novo. Devolve o que o aparelho guarda para cifrar sem pedir a senha de novo.
export async function deriveKey(passphrase, salt = bytesToText(crypto.getRandomValues(new Uint8Array(16))), iter = ITERATIONS) {
  if (!Number.isInteger(iter) || iter < 1 || iter > 5000000) throw Error('A cópia da conta está em um formato que esta versão não conhece.');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: textToBytes(salt), iterations: iter }, material, 256);
  return { key: bytesToText(new Uint8Array(bits)), salt, iter };
}

const aesKey = (key, use) => crypto.subtle.importKey('raw', textToBytes(key), 'AES-GCM', false, [use]);

export async function seal(data, { key, salt, iter }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(key, 'encrypt'), new TextEncoder().encode(JSON.stringify(data)));
  return { format: FORMAT, v: 1, iter, salt, iv: bytesToText(iv), ct: bytesToText(new Uint8Array(cipher)) };
}

export async function open(envelope, { key }) {
  if (!isSealed(envelope) || envelope.v !== 1) throw Error('A cópia da conta está em um formato que esta versão não conhece.');
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: textToBytes(envelope.iv) }, await aesKey(key, 'decrypt'), textToBytes(envelope.ct));
  } catch { throw Error(WRONG_PASSPHRASE); }
  return JSON.parse(new TextDecoder().decode(plain));
}
