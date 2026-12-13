// Leitura de extrato bancário (OFX 1.x/2.x e CSV). Não grava nada: devolve os movimentos lidos.
// Valores saem em centavos com sinal: negativo é saída, positivo é entrada.

const MAX_ENTRIES = 5000;

const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Bancos brasileiros costumam exportar em Windows-1252; só é UTF-8 quando os bytes são válidos.
export function decodeStatement(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, ''); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function isoDate(year, month, day) {
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const date = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

function parseDate(value) {
  const text = String(value ?? '').trim();
  let m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return isoDate(m[1], m[2], m[3]);
  m = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/);
  if (m) return isoDate(m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]);
  return null;
}

// "1.234,56", "-1234.56", "R$ 1.234,56", "1.234,56 D", "(12,00)".
export function parseAmount(value) {
  let text = String(value ?? '').replace(/R\$|\s| /gi, '');
  if (!text) return null;
  let sign = 1;
  if (/^\(.*\)$/.test(text)) { sign = -1; text = text.slice(1, -1); }
  const suffix = text.match(/([CD])$/i);
  if (suffix) { if (suffix[1].toUpperCase() === 'D') sign = -1; text = text.slice(0, -1); }
  if (text.includes('-')) sign = -1;
  text = text.replace(/[+-]/g, '');
  if (!/^\d[\d.,]*$/.test(text)) return null;
  const comma = text.lastIndexOf(','), dot = text.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) text = comma > dot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  else if (comma >= 0) text = text.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
  const cents = Math.round(Number(text) * 100);
  return Number.isSafeInteger(cents) ? sign * cents : null;
}

const entities = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function parseOfx(text) {
  // No OFX 1.x (SGML) as etiquetas de valor não fecham: o valor vai até a próxima "<" ou o fim da linha.
  const tag = (block, name) => entities((block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))?.[1] || '').trim());
  const account = tag(text, 'ACCTID');
  const entries = [];
  for (const block of text.split(/<STMTTRN>/i).slice(1)) {
    const body = block.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    const posted = tag(body, 'DTPOSTED').match(/^(\d{4})(\d{2})(\d{2})/);
    const date = posted && isoDate(posted[1], posted[2], posted[3]);
    const cents = parseAmount(tag(body, 'TRNAMT'));
    if (!date || !cents) continue;
    const name = tag(body, 'NAME'), memo = tag(body, 'MEMO');
    const description = [name, memo === name ? '' : memo].filter(Boolean).join(' - ') || 'Movimentação';
    entries.push({ date, cents, description, id: tag(body, 'FITID') });
  }
  return { format: 'ofx', card: /<CCSTMTRS>/i.test(text), account, entries };
}

function splitCsv(text, delimiter) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (char !== '\r') cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(cells => cells.some(value => value.trim()));
}

const COLUMNS = {
  date: /^(data|date|data (do )?(lancamento|movimento|movimentacao|transacao|compra))$/,
  amount: /^(valor|amount|quantia|valor ?\(r\$\)|valor \(em r\$\))$/,
  credit: /^(credito|entrada)s?( ?\(r\$\))?$/,
  debit: /^(debito|saida)s?( ?\(r\$\))?$/,
  id: /^(identificador|id|id da transacao)$/,
  type: /^(tipo|d\/c|c\/d)$/
};
const DESCRIPTION = /^(descricao|description|title|titulo|historico|lancamento|memo|estabelecimento|detalhes?|complemento)$/;

function parseCsv(text) {
  // O cabeçalho pode vir depois de linhas com nome, conta e período.
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < Math.min(lines.length, 30); index++) {
    for (const delimiter of [';', ',', '\t']) {
      const header = splitCsv(lines[index], delimiter)[0]?.map(fold);
      if (!header || header.length < 2) continue;
      const column = {};
      for (const [name, pattern] of Object.entries(COLUMNS)) column[name] = header.findIndex(value => pattern.test(value));
      if (column.date < 0 || (column.amount < 0 && column.credit < 0 && column.debit < 0)) continue;
      const described = header.map((value, i) => DESCRIPTION.test(value) ? i : -1).filter(i => i >= 0);
      const rows = splitCsv(lines.slice(index + 1).join('\n'), delimiter);
      // Fatura de cartão do Nubank (date,title,amount): gasto vem positivo.
      const card = header.includes('title') && header.includes('amount') && header.includes('date');
      const entries = [];
      for (const row of rows) {
        const date = parseDate(row[column.date]);
        let cents = column.amount >= 0 ? parseAmount(row[column.amount]) : null;
        if (cents === null) {
          const credit = column.credit >= 0 ? parseAmount(row[column.credit]) : null;
          const debit = column.debit >= 0 ? parseAmount(row[column.debit]) : null;
          cents = credit ? Math.abs(credit) : debit ? -Math.abs(debit) : null;
        }
        if (cents > 0 && column.type >= 0 && /^(d|debito)$/.test(fold(row[column.type]))) cents = -cents;
        const description = described.map(i => (row[i] || '').trim()).filter((value, i, all) => value && all.indexOf(value) === i).join(' - ') || 'Movimentação';
        if (!date || !cents || /^saldo( |$)/.test(fold(description))) continue;
        entries.push({ date, cents, description, id: column.id >= 0 ? (row[column.id] || '').trim() : '' });
      }
      return { format: 'csv', card, account: '', entries };
    }
  }
  return null;
}

export function parseStatement(bytes) {
  const text = decodeStatement(bytes);
  const result = /<OFX>/i.test(text) ? parseOfx(text) : parseCsv(text);
  if (!result?.entries.length) throw Error('Não encontrei movimentações neste arquivo. Exporte o extrato do banco em OFX ou CSV.');
  if (result.entries.length > MAX_ENTRIES) throw Error(`Extrato grande demais: importe no máximo ${MAX_ENTRIES} movimentações por vez.`);
  return result;
}

// Pagamento de fatura e dinheiro guardado não são gasto nem renda: contá-los somaria duas vezes.
export function isOwnMovement(description, { card = false, cents = 0 } = {}) {
  const text = fold(description);
  if (/(pag\w*|quitacao)\b.{0,25}\bfatura|\bfatura\b.{0,25}\bpag\w*|pag\w* (de |do )?cartao (de )?credito/.test(text)) return true;
  if (/entre (minhas )?contas|mesma titularidade|(aplicacao|resgate) (em |de |do )?(investimento|rdb|cdb|poupanca)/.test(text)) return true;
  return card && cents > 0 && /pagamento (recebido|efetuado)/.test(text);
}

// Chave que identifica o mesmo movimento quando o extrato é importado de novo.
export function entryKeys({ account, entries }) {
  const seen = new Map();
  return entries.map(entry => {
    const base = entry.id ? `id:${account}:${entry.id}:${entry.date}:${entry.cents}` : `tx:${entry.date}:${entry.cents}:${fold(entry.description)}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}#${count}`;
  });
}
