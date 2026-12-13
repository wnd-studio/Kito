import './style.css';
import '../../public/motion.js'; // mesmas regras de movimento do PC
import { loadSync, saveSync, syncState, patchSync, isLoggedIn, login, logout, exchange, normalizeServer } from './sync.js';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import { setupRubberBand } from './rubber.js';
import { createCloudAuth } from './cloud.js';
import { createCloudBackup, hasData } from './backup.js';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { initialData, normalizeData, today, month, money, parseCents, safeUrl, billForMonth, newEntry,
  JOB_STATUSES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, DEFAULT_CATEGORY, categoryMeta, monthSummary, monthHistory,
  shiftMonth, APPEARANCES, ACCENTS } from './model.js';

const storageKey = 'kito.mobile.data.v1';
const native = Capacitor.isNativePlatform();
const main = document.querySelector('#main');
setupRubberBand(main);
const motion = globalThis.kitoMotion;
motion.swipeToCheck(main, '.tick');
let renderedPage = null;
const tabs = document.querySelector('#tabs');
const header = document.querySelector('#app-header');
const headerTitle = document.querySelector('#header-title');
const editor = document.querySelector('#editor');
const form = document.querySelector('#editor-form');
const editorFieldsBox = document.querySelector('#editor-fields');
const confirmDialog = document.querySelector('#confirm-dialog');
const toast = document.querySelector('#toast');
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

const navigation = [
  ['home', 'Hoje', 'today'], ['tasks', 'Tarefas', 'checklist'],
  ['routine', 'Rotina', 'repeat'], ['finance', 'Finanças', 'wallet'],
  ['more', 'Mais', 'grid']
];
const pages = {home:'Hoje', tasks:'Tarefas', routine:'Rotina', finance:'Finanças', more:'Mais',
  jobs:'Vagas', spaces:'Espaços', shortcuts:'Atalhos', settings:'Configurações', account:'Conta'};
const kindNames = {tasks:'tarefa', routines:'atividade', transactions:'lançamento', bills:'conta', jobs:'vaga', spaces:'espaço', shortcuts:'atalho'};
const kindGender = {tasks:'a', routines:'a', transactions:'o', bills:'a', jobs:'a', spaces:'o', shortcuts:'o'};

// Ícones de linha no espírito do SF Symbols (mesmo conjunto do Kito para Windows).
const icons = {
  today:'<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4"/><circle cx="12" cy="15" r="2.2"/>',
  checklist:'<path d="m3.8 6.2 1.6 1.6 2.8-3M3.8 12.7l1.6 1.6 2.8-3M11 6.5h9M11 13h9M11 19.5h9M4.5 19.5h2"/>',
  repeat:'<path d="M17 3.5 20 6.5l-3 3M4 11V9.5a3 3 0 0 1 3-3h13M7 20.5 4 17.5l3-3M20 13v1.5a3 3 0 0 1-3 3H4"/>',
  wallet:'<path d="M19 7.5V6a2 2 0 0 0-2-2H6a2.5 2.5 0 0 0 0 5h13a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 20H6a2.5 2.5 0 0 1-2.5-2.5v-11"/><circle cx="16.5" cy="14.5" r="1.2"/>',
  grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  chevron:'<path d="m9.5 6 6 6-6 6"/>',
  chevronLeft:'<path d="m14.5 6-6 6 6 6"/>',
  trash:'<path d="M4.5 7h15M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2M6.5 7l.8 11.5A2 2 0 0 0 9.3 20.5h5.4a2 2 0 0 0 2-1.9L17.5 7M10.2 11v5.5M13.8 11v5.5"/>',
  pencil:'<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
  external:'<path d="M14 4.5h5.5V10M19.5 4.5 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18"/>',
  folder:'<path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.6l2 2.2H18a2.5 2.5 0 0 1 2.5 2.5V17a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17Z"/>',
  link:'<path d="M10.5 13.5a4.6 4.6 0 0 0 6.5 0l2.2-2.2a4.6 4.6 0 0 0-6.5-6.5l-1 1M13.5 10.5a4.6 4.6 0 0 0-6.5 0l-2.2 2.2a4.6 4.6 0 0 0 6.5 6.5l1-1"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.4A7.5 7.5 0 0 0 7 6.4l-2.4-.9-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.4h4l.4-2.4a7.5 7.5 0 0 0 2.6-1.5l2.4.9 2-3.4Z"/>',
  download:'<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  upload:'<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14"/>',
  receipt:'<path d="M6 3.5h12v17l-2.5-1.5-2 1.5-1.5-1.5-1.5 1.5-2-1.5L6 20.5Z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  income:'<path d="M17.5 6.5 6.5 17.5M6.5 9v8.5H15"/>',
  expense:'<path d="M6.5 17.5 17.5 6.5M9 6.5h8.5V15"/>',
  trendUp:'<path d="m3.5 16.5 5.5-5.5 4 4 7-7.5M15 7.5h5v5"/>',
  trendDown:'<path d="m3.5 7.5 5.5 5.5 4-4 7 7.5M15 16.5h5v-5"/>',
  pie:'<path d="M11 3.6A8.5 8.5 0 1 0 20.4 13H11Z"/><path d="M14 3.5a7 7 0 0 1 6.5 6.5H14Z"/>',
  check:'<path d="m6.5 12.5 3.5 3.5 7.5-8"/>',
  // categorias
  fork:'<path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v6M16.5 21V3c-2 1.2-3 3.8-3 7v3h3"/>',
  house:'<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h3.5v-6h3v6H17a1.5 1.5 0 0 0 1.5-1.5V9.5"/>',
  car:'<path d="M5 16.5V12l1.8-4.4A2 2 0 0 1 8.7 6.3h6.6a2 2 0 0 1 1.9 1.3L19 12v4.5"/><path d="M3.5 12h17v4.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5ZM6 18v2M18 18v2"/>',
  heart:'<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z"/>',
  book:'<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5ZM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5Z"/>',
  bag:'<path d="M5.5 8h13l-1 11.2a1.5 1.5 0 0 1-1.5 1.3H8a1.5 1.5 0 0 1-1.5-1.3Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  cloud:'<path d="M7 18.5h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 18.5Z"/>',
  tv:'<rect x="3" y="5" width="18" height="12.5" rx="2.5"/><path d="M8 21h8M10.2 8.8v5.4L15 11.5Z"/>',
  transfer:'<path d="M4 8.5h14.5M15 5l3.5 3.5L15 12M20 15.5H5.5M9 12l-3.5 3.5L9 19"/>',
  dots:'<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  spark:'<path d="M12 3.5c.6 3.9 1.8 5.1 5.5 5.7v.6c-3.7.6-4.9 1.8-5.5 5.7h-.4c-.6-3.9-1.8-5.1-5.6-5.7v-.6c3.8-.6 5-1.8 5.6-5.7Z"/>',
  refund:'<path d="M9 14.5 4.5 10 9 5.5"/><path d="M4.5 10H15a4.5 4.5 0 0 1 0 9h-3"/>',
  coins:'<ellipse cx="9" cy="7" rx="5.5" ry="2.5"/><path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5S14.5 12.4 14.5 11V7M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5 1.2 0 2.3-.2 3.2-.5"/><ellipse cx="16" cy="14.5" rx="4.5" ry="2"/><path d="M11.5 14.5v3c0 1.1 2 2 4.5 2s4.5-.9 4.5-2v-3"/>'
};
const categoryIcon = {food:'fork', home:'house', transport:'car', health:'heart', education:'book', shopping:'bag',
  subscriptions:'cloud', entertainment:'tv', taxes:'receipt', transfer:'transfer', other:'dots',
  'income-salary':'briefcase', 'income-freelance':'spark', 'income-refund':'refund', 'income-investment':'trendUp', 'income-other':'coins'};
const TONES = new Set(['red','orange','yellow','green','mint','teal','cyan','blue','indigo','purple','pink','brown','gray','accent']);
const toneClass = tone => TONES.has(tone) ? tone : 'gray';

const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.dots}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const tile = (name, tone, size = '') => `<span class="tile tone-${toneClass(tone)}${size ? ` ${size}` : ''}">${icon(name, size === 'lg' ? 24 : 17)}</span>`;
const categoryTile = (meta, size = '') => tile(categoryIcon[meta.icon] || 'dots', meta.tone, size);
const empty = (glyph, tone, title, detail) => `<div class="empty">${tile(glyph, tone, 'lg')}<strong>${esc(title)}</strong><p>${esc(detail)}</p></div>`;
const addButton = (type, label) => `<button class="pill-button" type="button" data-add="${type}">${icon('plus', 16)}<span>${esc(label)}</span></button>`;
const editBody = (kind, id, inner) => `<button class="row-body row-hit" type="button" data-edit="${kind}" data-id="${id}">${inner}<span class="sr-only">, editar</span></button>`;
const percentOf = (part, whole) => whole ? Math.round(part / whole * 100) : 0;
const pct = value => value.toLocaleString('pt-BR', {maximumFractionDigits: 1});

let data = initialData();
let page = 'home';
let financeMonth = month();
let saving = Promise.resolve();
let rev = 0, syncing = false, syncAgain = false, syncTimer = null;
let draftEditor = null;

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(notify.timeout);
  notify.timeout = setTimeout(() => toast.classList.remove('show'), 3000);
}
function persist(local = true) {
  if (local && isLoggedIn()) { rev += 1; patchSync({dirty: true}); saveSync(native).catch(() => {}); scheduleSync(); }
  if (local) scheduleBackup();
  const snapshot = JSON.stringify(data);
  saving = saving.catch(() => {}).then(async () => {
    if (native) await Preferences.set({key: storageKey, value: snapshot});
    else localStorage.setItem(storageKey, snapshot);
  });
  return saving;
}
async function mutate(operation) {
  const previous = structuredClone(data);
  try {
    operation();
    await persist();
    render();
    return true;
  } catch (error) {
    data = previous;
    notify(error.message || 'Não foi possível salvar.');
    render();
    return false;
  }
}

// ───────────── Aparência ─────────────
function applyAppearance() {
  const {appearance, accent} = data.settings;
  const root = document.documentElement;
  root.dataset.theme = APPEARANCES.includes(appearance) ? appearance : 'auto';
  root.dataset.accent = ACCENTS.includes(accent) ? accent : 'kito';
  const dark = appearance === 'dark' || (appearance === 'auto' && darkQuery.matches);
  if (native) {
    // No Android a faixa do sistema mostra o fundo escuro da janela: os ícones precisam ser sempre claros.
    const android = Capacitor.getPlatform() === 'android';
    StatusBar.setStyle({style: dark || android ? Style.Dark : Style.Light}).catch(() => {});
    if (android) StatusBar.setBackgroundColor({color: '#141615'}).catch(() => {});
  }
}
darkQuery.addEventListener?.('change', applyAppearance);

// ───────────── Formatação ─────────────
const shortDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return '';
  const [year, mon, day] = value.split('-').map(Number);
  const sameYear = year === new Date().getFullYear();
  return new Intl.DateTimeFormat('pt-BR', {day:'numeric', month:'short', ...(sameYear ? {} : {year:'numeric'})})
    .format(new Date(year, mon - 1, day)).replace('.', '');
};
const relativeDue = value => {
  if (!value) return '';
  if (value === today()) return 'Hoje';
  if (value < today()) return `Atrasada · ${shortDate(value)}`;
  return shortDate(value);
};
const monthName = (key, withYear = true) => {
  const [year, mon] = key.split('-').map(Number);
  const label = new Intl.DateTimeFormat('pt-BR', {month:'long', ...(withYear ? {year:'numeric'} : {})}).format(new Date(year, mon - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
};
const shortMonth = key => {
  const [year, mon] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', {month:'short'}).format(new Date(year, mon - 1, 1)).replace('.', '');
};
const compactMoney = cents => {
  const value = Math.abs(cents) / 100;
  if (value >= 1000) return `R$ ${(value / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 1})} mil`;
  return `R$ ${value.toLocaleString('pt-BR', {maximumFractionDigits: 0})}`;
};

// ───────────── Componentes ─────────────
function largeTitle(title, subtitle = '', action = '') {
  return `<header class="page-head"><div class="page-head-text"><h1 class="large-title">${esc(title)}</h1>${subtitle ? `<p class="page-sub">${esc(subtitle)}</p>` : ''}</div>${action}</header>`;
}
function group(title, content, right = '', footer = '') {
  return `<section class="group">${title || right ? `<div class="group-head"><h2>${esc(title)}</h2>${right}</div>` : ''}<div class="inset">${content}</div>${footer ? `<p class="group-foot">${footer}</p>` : ''}</section>`;
}
function ring(value, tone, label) {
  const radius = 21, circumference = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(100, value)) / 100 * circumference;
  return `<svg class="ring tone-${toneClass(tone)}" width="52" height="52" viewBox="0 0 54 54" role="img" aria-label="${esc(label)}"><circle class="ring-track" cx="27" cy="27" r="${radius}" fill="none" stroke-width="6"/><circle class="ring-value" cx="27" cy="27" r="${radius}" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${filled.toFixed(2)} ${circumference.toFixed(2)}" transform="rotate(-90 27 27)"/></svg>`;
}
function bar(value, tone, label) {
  const width = Math.max(0, Math.min(100, value));
  return `<svg class="bar tone-${toneClass(tone)}" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${esc(label)}"><rect class="bar-track" width="100" height="6" rx="3"/><rect class="bar-value" width="${width.toFixed(1)}" height="6" rx="3"/></svg>`;
}
function donut(segments, centerTop, centerBottom) {
  const radius = 54, stroke = 16, circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, item) => sum + item.amount_cents, 0);
  const gap = segments.length > 1 ? 2 : 0;
  let offset = 0;
  const arcs = segments.map(item => {
    const length = total ? item.amount_cents / total * circumference : 0;
    const visible = Math.max(.5, length - gap);
    const arc = `<circle class="donut-arc tone-${toneClass(item.tone)}" cx="70" cy="70" r="${radius}" fill="none" stroke-width="${stroke}" stroke-dasharray="${visible.toFixed(2)} ${(circumference - visible).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 70 70)"/>`;
    offset += length;
    return arc;
  }).join('');
  return `<svg class="donut" width="148" height="148" viewBox="0 0 140 140" role="img" aria-label="Gastos por categoria: ${esc(segments.map(item => `${item.name} ${pct(item.percent)}%`).join(', '))}"><circle class="donut-track" cx="70" cy="70" r="${radius}" fill="none" stroke-width="${stroke}"/>${arcs}<text x="70" y="68" text-anchor="middle" class="donut-top">${esc(centerTop)}</text><text x="70" y="86" text-anchor="middle" class="donut-bottom">${esc(centerBottom)}</text></svg>`;
}
function historyChart(history) {
  const max = Math.max(1, ...history.flatMap(entry => [entry.income, entry.expense]));
  const width = 320, height = 132, base = height - 20, slot = width / history.length, barWidth = 13;
  const bars = history.map((entry, index) => {
    const x = index * slot + slot / 2;
    const incomeHeight = entry.income ? Math.max(3, entry.income / max * (base - 6)) : 0;
    const expenseHeight = entry.expense ? Math.max(3, entry.expense / max * (base - 6)) : 0;
    const current = entry.month === financeMonth ? ' is-current' : '';
    return `<g class="chart-slot${current}"><rect class="chart-income" x="${(x - barWidth - 1.5).toFixed(1)}" y="${(base - incomeHeight).toFixed(1)}" width="${barWidth}" height="${incomeHeight.toFixed(1)}" rx="3.5"/><rect class="chart-expense" x="${(x + 1.5).toFixed(1)}" y="${(base - expenseHeight).toFixed(1)}" width="${barWidth}" height="${expenseHeight.toFixed(1)}" rx="3.5"/><text x="${x.toFixed(1)}" y="${height - 4}" text-anchor="middle" class="chart-label">${esc(shortMonth(entry.month))}</text></g>`;
  }).join('');
  const label = history.map(entry => `${monthName(entry.month)}: entrou ${money(entry.income)}, saiu ${money(entry.expense)}`).join('; ');
  return `<svg class="history-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}"><line class="chart-base" x1="0" x2="${width}" y1="${base + .5}" y2="${base + .5}"/>${bars}</svg>`;
}
function trend(changePercent, goodWhenUp, previousMonth) {
  if (changePercent === null || changePercent === undefined) return `<span class="trend flat">Sem mês anterior</span>`;
  if (changePercent === 0) return `<span class="trend flat">Igual ao mês anterior</span>`;
  const up = changePercent > 0;
  // Mesmo formato do desktop: sinal explícito e "vs. mês anterior".
  return `<span class="trend ${up === goodWhenUp ? 'good' : 'bad'}">${icon(up ? 'trendUp' : 'trendDown', 13)}${up ? '+' : '−'}${pct(Math.abs(changePercent))}% vs. mês anterior</span>`;
}

// ───────────── Linhas ─────────────
function taskRow(task) {
  const due = relativeDue(task.due_on);
  const late = !task.done && task.due_on && task.due_on < today();
  return `<article class="list-row ${task.done ? 'is-done' : ''}"><button class="tick ${task.done ? 'checked' : ''}" type="button" data-toggle="tasks" data-id="${task.id}" aria-pressed="${task.done}" aria-label="${task.done ? 'Reabrir' : 'Concluir'} ${esc(task.title)}">${icon('check', 14)}</button>${editBody('tasks', task.id, `<strong>${esc(task.title)}</strong>${due ? `<small class="${late ? 'late' : ''}">${esc(due)}</small>` : ''}`)}</article>`;
}
function routineRow(item) {
  const done = data.routineDays[`${today()}:${item.id}`] === true;
  return `<article class="list-row ${done ? 'is-done' : ''}"><button class="tick ${done ? 'checked' : ''}" type="button" data-toggle="routines" data-id="${item.id}" aria-pressed="${done}" aria-label="${done ? 'Desfazer' : 'Marcar'} ${esc(item.title)}">${icon('check', 14)}</button>${editBody('routines', item.id, `<strong>${esc(item.title)}</strong><small>${esc(item.time || 'Todos os dias')}</small>`)}</article>`;
}
function billRow(bill, selected = month()) {
  const displayed = billForMonth(bill, selected);
  if (!displayed) return '';
  const paid = data.billPayments[`${selected}:${bill.id}`] === true;
  const late = !paid && displayed.due_on < today();
  return `<article class="list-row ${paid ? 'is-done' : ''}"><button class="tick ${paid ? 'checked' : ''}" type="button" data-toggle="bills" data-id="${bill.id}" data-month="${selected}" aria-pressed="${paid}" aria-label="${paid ? 'Marcar como não paga' : 'Marcar como paga'}: ${esc(bill.title)}">${icon('check', 14)}</button>${editBody('bills', bill.id, `<strong>${esc(bill.title)}</strong><small class="${late ? 'late' : ''}">${paid ? 'Paga' : late ? 'Atrasada' : 'Vence'} · ${esc(shortDate(displayed.due_on))}${bill.repeat ? ' · Mensal' : ''}</small>`)}<span class="row-money">${money(bill.amount_cents)}</span></article>`;
}
function transactionRow(item) {
  const meta = categoryMeta(item.type, item.category);
  const income = item.type === 'income';
  return `<button class="list-row transaction row-hit" type="button" data-edit="transactions" data-id="${item.id}">${categoryTile(meta)}<span class="row-body"><strong>${esc(item.title)}</strong><small>${esc(meta.name)} · ${esc(shortDate(item.occurred_on))}</small></span><span class="row-money ${income ? 'positive' : ''}">${income ? '+' : '−'}${money(item.amount_cents)}</span><span class="sr-only">, editar</span></button>`;
}

// ───────────── Telas ─────────────
function renderHome() {
  const finished = data.tasks.filter(item => item.done).length;
  const routineDone = data.routines.filter(item => data.routineDays[`${today()}:${item.id}`]).length;
  const summary = monthSummary(data);
  const pending = data.tasks.filter(item => !item.done);
  const unpaid = data.bills.filter(item => billForMonth(item) && !data.billPayments[`${month()}:${item.id}`]);
  const dateLine = new Intl.DateTimeFormat('pt-BR', {weekday:'long', day:'numeric', month:'long'}).format(new Date());
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const taskPercent = percentOf(finished, data.tasks.length);
  const routinePercent = percentOf(routineDone, data.routines.length);
  const topCategory = summary.categories[0];
  return `${largeTitle('Hoje', `${greeting} · ${dateLine}`)}
    <p class="lede">Seu dia, num lugar só.</p>
    <div class="summary-grid">
      <button class="summary-card" type="button" data-nav="tasks">${ring(taskPercent, 'orange', `${taskPercent}% das tarefas concluídas`)}<span class="summary-text"><span class="summary-label">Tarefas</span><strong>${finished}<small> de ${data.tasks.length}</small></strong></span></button>
      <button class="summary-card" type="button" data-nav="routine">${ring(routinePercent, 'teal', `${routinePercent}% da rotina feita hoje`)}<span class="summary-text"><span class="summary-label">Rotina</span><strong>${routineDone}<small> de ${data.routines.length}</small></strong></span></button>
    </div>
    <button class="balance-card" type="button" data-nav="finance">
      <span class="balance-top">${tile('wallet', 'green')}<span>Resultado de ${esc(monthName(month(), false).toLowerCase())}</span><span class="row-chevron">${icon('chevron', 16)}</span></span>
      <strong class="balance-value ${summary.net < 0 ? 'negative' : ''}">${money(summary.net)}</strong>
      <span class="balance-split"><span><i class="dot income"></i>Entrou ${money(summary.income)}</span><span><i class="dot expense"></i>Saiu ${money(summary.expense)}</span></span>
      ${topCategory ? `<span class="balance-note">${categoryTile(topCategory, 'sm')}Maior gasto: ${esc(topCategory.name)} · ${money(topCategory.amount_cents)}</span>` : ''}
    </button>
    ${group('Prioridades', pending.length ? pending.slice(0, 4).map(taskRow).join('') : empty('checklist', 'orange', 'Tudo em dia', 'Adicione uma tarefa para começar.'), `<button class="text-button" type="button" data-nav="tasks">Ver todas</button>`)}
    ${data.routines.length ? group('Rotina de hoje', data.routines.slice(0, 4).map(routineRow).join(''), `<button class="text-button" type="button" data-nav="routine">Abrir</button>`) : ''}
    ${group('Contas deste mês', unpaid.length ? unpaid.slice(0, 3).map(bill => billRow(bill)).join('') : empty('receipt', 'green', 'Sem contas pendentes', 'Seus pagamentos estão em dia.'), `<button class="text-button" type="button" data-nav="finance">Finanças</button>`)}`;
}
function renderTasks() {
  const active = data.tasks.filter(item => !item.done);
  const done = data.tasks.filter(item => item.done);
  return largeTitle('Tarefas', `${active.length} pendente${active.length === 1 ? '' : 's'}`, addButton('tasks', 'Nova')) +
    group('A fazer', active.length ? active.map(taskRow).join('') : empty('checklist', 'orange', 'Lista limpa', 'Nenhuma tarefa pendente.')) +
    (done.length ? group('Concluídas', done.map(taskRow).join('')) : '');
}
function renderRoutine() {
  const complete = data.routines.filter(item => data.routineDays[`${today()}:${item.id}`]).length;
  const percent = percentOf(complete, data.routines.length);
  return largeTitle('Rotina', `${complete} de ${data.routines.length} hábitos hoje`, addButton('routines', 'Adicionar')) +
    (data.routines.length ? `<div class="progress-card">${ring(percent, 'teal', `${percent}% da rotina de hoje`)}<div><strong>${percent}% do dia</strong><p>A rotina recomeça todo dia. O histórico fica salvo no aparelho.</p></div></div>` : '') +
    group('Para hoje', data.routines.length ? data.routines.map(routineRow).join('') : empty('repeat', 'teal', 'Comece pequeno', 'Adicione um hábito para repetir todos os dias.'));
}
function renderFinance() {
  const summary = monthSummary(data, financeMonth);
  const history = monthHistory(data, financeMonth, 6);
  const isCurrent = financeMonth === month();
  const monthTransactions = data.transactions.filter(item => item.occurred_on.slice(0, 7) === financeMonth)
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.id - a.id);
  const bills = data.bills.map(bill => billRow(bill, financeMonth)).filter(Boolean);
  const owed = data.bills.filter(bill => billForMonth(bill, financeMonth) && !data.billPayments[`${financeMonth}:${bill.id}`])
    .reduce((sum, bill) => sum + bill.amount_cents, 0);
  const switcher = `<div class="month-switch" role="group" aria-label="Escolher mês"><button class="round-button" type="button" data-month-step="-1" aria-label="Mês anterior">${icon('chevronLeft', 18)}</button><span class="month-label" aria-live="polite">${esc(monthName(financeMonth))}</span><button class="round-button" type="button" data-month-step="1" aria-label="Próximo mês">${icon('chevron', 18)}</button></div>`;
  const savings = summary.income ? Math.round(summary.net / summary.income * 100) : null;
  const caption = savings === null ? (summary.expense ? 'Nenhuma entrada registrada neste mês.' : 'Nenhum lançamento neste mês.')
    : summary.net >= 0 ? `Você guardou ${savings}% do que entrou.` : 'Você gastou mais do que entrou.';
  const overview = `<section class="money-hero">
      <span class="money-label">Resultado do mês</span>
      <strong class="money-value ${summary.net < 0 ? 'negative' : ''}">${money(summary.net)}</strong>
      <span class="money-caption">${esc(caption)}</span>
      <div class="flow-grid">
        <div class="flow">${tile('income', 'green')}<span class="flow-label">Entrou</span><strong>${money(summary.income)}</strong>${trend(summary.incomeChange, true, summary.previousMonth)}</div>
        <div class="flow">${tile('expense', 'orange')}<span class="flow-label">Saiu</span><strong>${money(summary.expense)}</strong>${trend(summary.expenseChange, false, summary.previousMonth)}</div>
      </div>
    </section>`;
  const where = summary.categories.length
    ? `<div class="donut-block">${donut(summary.categories, compactMoney(summary.expense), 'em gastos')}<ul class="legend">${summary.categories.slice(0, 5).map(item => `<li><i class="swatch tone-${toneClass(item.tone)}"></i><span>${esc(item.name)}</span><b>${pct(item.percent)}%</b></li>`).join('')}</ul></div>` +
      summary.categories.map(item => `<article class="list-row category-row">${categoryTile(item)}<div class="row-body"><span class="category-line"><strong>${esc(item.name)}</strong><span class="row-money">${money(item.amount_cents)}</span></span>${bar(item.percent, item.tone, `${pct(item.percent)}% dos gastos`)}<small>${item.count} ${item.count === 1 ? 'lançamento' : 'lançamentos'} · ${pct(item.percent)}% dos gastos</small></div></article>`).join('')
    : empty('pie', 'indigo', 'Nenhum gasto neste mês', 'Registre uma despesa para ver para onde vai o dinheiro.');
  const sources = summary.incomeSources.map(item => `<article class="list-row category-row">${categoryTile(item)}<div class="row-body"><span class="category-line"><strong>${esc(item.name)}</strong><span class="row-money positive">+${money(item.amount_cents)}</span></span><small>${item.count} ${item.count === 1 ? 'entrada' : 'entradas'} · ${pct(item.percent)}% do que entrou</small></div></article>`).join('');
  const historyBlock = history.some(entry => entry.income || entry.expense)
    ? `<div class="chart-card">${historyChart(history)}<div class="chart-key"><span><i class="dot income"></i>Entradas</span><span><i class="dot expense"></i>Saídas</span></div></div>` : '';
  const monthWord = monthName(financeMonth, false).toLowerCase();
  return largeTitle('Finanças', '', addButton('transactions', 'Lançamento')) + switcher + overview +
    group('Para onde foi o dinheiro', where) +
    (sources ? group('De onde veio', sources) : '') +
    (historyBlock ? group('Últimos 6 meses', historyBlock) : '') +
    group('Contas a pagar', bills.join('') || empty('receipt', 'green', 'Nenhuma conta', 'Cadastre uma conta avulsa ou mensal.'), addButton('bills', 'Nova conta'), owed ? `Falta pagar ${esc(money(owed))} em ${esc(monthWord)}.` : '') +
    group(isCurrent ? 'Movimentações do mês' : `Movimentações de ${monthWord}`,
      monthTransactions.length ? monthTransactions.slice(0, 80).map(transactionRow).join('') : empty('wallet', 'green', 'Sem lançamentos', 'Registre entradas e saídas manualmente.'));
}
function renderMore() {
  const links = [['jobs','Vagas','Acompanhe candidaturas','briefcase','indigo', data.jobs.length], ['spaces','Espaços','Notas e listas pessoais','folder','purple', data.spaces.length], ['shortcuts','Atalhos','Seus links num lugar','link','pink', data.shortcuts.length], ['settings','Configurações','Aparência, backup e dados','gear','gray', '']];
  return largeTitle('Mais') + group('', links.map(([id,label,description,glyph,tone,count]) => `<button class="list-row nav-row" type="button" data-nav="${id}">${tile(glyph, tone)}<span class="row-body"><strong>${label}</strong><small>${description}</small></span>${count !== '' ? `<span class="row-count">${count}</span>` : ''}<span class="row-chevron">${icon('chevron', 16)}</span></button>`).join('')) +
    `<p class="footnote">Os dados do Kito Mobile ficam neste aparelho. Integrações com Gmail, bancos e o computador estão na versão para Windows.</p>`;
}
// Mesmos rótulos e tons dos .status-* do desktop quando o conceito coincide.
const jobStatus = {saved:['Para revisar','blue'], applied:['Candidatura enviada','green'], interview:['Entrevista','orange'], accepted:['Aprovada','indigo'], rejected:['Encerrada','gray']};
const scoreTone = score => score >= 80 ? 'green' : score >= 60 ? 'accent' : 'gray';
function scoreRing(score) {
  const radius = 11, circumference = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(100, score)) / 100 * circumference;
  return `<span class="score"><svg class="ring score-ring tone-${toneClass(scoreTone(score))}" width="28" height="28" viewBox="0 0 28 28" role="img" aria-label="Aderência ${score} de 100"><circle class="ring-track" cx="14" cy="14" r="${radius}" fill="none" stroke-width="3.5"/><circle class="ring-value" cx="14" cy="14" r="${radius}" fill="none" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${filled.toFixed(2)} ${circumference.toFixed(2)}" transform="rotate(-90 14 14)"/></svg><b>${score}</b></span>`;
}
function renderJobs() {
  const counts = JOB_STATUSES.map(status => [status, data.jobs.filter(item => item.status === status).length]).filter(([, count]) => count);
  return largeTitle('Vagas', `${data.jobs.length} ${data.jobs.length === 1 ? 'oportunidade acompanhada' : 'oportunidades acompanhadas'}`, addButton('jobs', 'Nova vaga')) +
    (counts.length ? `<div class="status-strip">${counts.map(([status, count]) => `<span class="status-chip tone-${jobStatus[status][1]}"><b>${count}</b>${esc(jobStatus[status][0])}</span>`).join('')}</div>` : '') +
    group('Suas oportunidades', data.jobs.length ? data.jobs.map(item => {
      const [label, tone] = jobStatus[item.status] || jobStatus.saved;
      return `<article class="list-row job-row">${tile('briefcase', 'indigo')}<div class="row-body"><strong>${esc(item.title)}</strong><small>${esc(item.company || 'Empresa não informada')}</small>${item.match_reason ? `<small class="job-reason">${esc(item.match_reason)}</small>` : ''}<span class="job-meta"><span class="status-pill tone-${tone}">${esc(label)}</span>${Number.isInteger(item.match_score) ? scoreRing(item.match_score) : ''}</span></div><div class="row-actions">${item.url ? `<button class="row-icon" type="button" data-open="${esc(item.url)}" aria-label="Abrir vaga ${esc(item.title)}">${icon('external', 17)}</button>` : ''}<button class="row-icon" type="button" data-edit="jobs" data-id="${item.id}" aria-label="Editar ${esc(item.title)}">${icon('pencil', 17)}</button></div></article>`;
    }).join('') : empty('briefcase', 'indigo', 'Sua busca começa aqui', 'Adicione vagas e acompanhe cada candidatura.'));
}
function renderSpaces() {
  return largeTitle('Espaços', 'Anotações e listas que ficam com você.', addButton('spaces', 'Criar')) +
    (data.spaces.length ? `<div class="spaces">${data.spaces.map(space => {
      const items = space.items || [];
      const done = items.filter(item => item.done).length;
      return `<article class="space-card"><div class="space-top">${tile('folder', 'purple')}<div class="space-title"><h2>${esc(space.title)}</h2>${items.length ? `<small>${done} de ${items.length} concluídos</small>` : ''}</div><button class="row-icon" type="button" data-edit="spaces" data-id="${space.id}" aria-label="Editar ${esc(space.title)}">${icon('pencil', 17)}</button></div>${space.note ? `<p class="space-note">${esc(space.note)}</p>` : ''}${items.length ? `<div class="space-list">${items.map((entry, index) => `<label class="space-check"><input type="checkbox" data-space-check="${space.id}" data-index="${index}" ${entry.done ? 'checked' : ''}><span class="check-ui" aria-hidden="true">${icon('check', 12)}</span><span class="check-text">${esc(entry.text)}</span></label>`).join('')}</div>` : ''}${(space.links || []).map(link => `<button class="space-link" type="button" data-open="${esc(link.url)}">${icon('link', 15)}<span>${esc(link.title)}</span>${icon('external', 14)}</button>`).join('')}</article>`;
    }).join('')}</div>` : group('', empty('folder', 'purple', 'Seu primeiro espaço', 'Guarde uma nota, um checklist e links importantes.')));
}
function renderShortcuts() {
  const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
  return largeTitle('Atalhos', 'Sites e ferramentas favoritas.', addButton('shortcuts', 'Novo')) +
    group('Seus links', data.shortcuts.length ? data.shortcuts.map(item => `<article class="list-row">${tile('link', 'pink')}<button class="row-body row-link" type="button" data-open="${esc(item.url)}"><strong>${esc(item.title)}</strong><small>${esc(host(item.url))}</small></button><button class="row-icon" type="button" data-edit="shortcuts" data-id="${item.id}" aria-label="Editar ${esc(item.title)}">${icon('pencil', 17)}</button></article>`).join('') : empty('link', 'pink', 'Adicione um link', 'Acesse seus favoritos pelo Kito.'));
}
function renderSettings() {
  const appearances = [['auto','Automático'],['light','Claro'],['dark','Escuro']];
  const accents = [['kito','Kito'],['blue','Azul'],['purple','Roxo'],['orange','Laranja'],['graphite','Grafite']];
  return largeTitle('Configurações') + cloudRows() + accountRow() +
    group('Aparência', `<div class="setting-block"><div class="segmented" role="radiogroup" aria-label="Aparência">${appearances.map(([id,label]) => `<button type="button" role="radio" aria-checked="${data.settings.appearance === id}" data-appearance="${id}" class="${data.settings.appearance === id ? 'selected' : ''}">${label}</button>`).join('')}</div></div><div class="setting-block"><span class="setting-label">Cor de destaque</span><div class="swatches" role="radiogroup" aria-label="Cor de destaque">${accents.map(([id,label]) => `<button type="button" role="radio" aria-checked="${data.settings.accent === id}" data-accent="${id}" class="swatch-button accent-${id} ${data.settings.accent === id ? 'selected' : ''}"><span class="swatch-dot" aria-hidden="true">${icon('check', 14)}</span><small>${label}</small></button>`).join('')}</div></div>`,
      '', 'Automático acompanha o modo claro ou escuro do aparelho.') +
    group('Seus dados', `<button class="list-row nav-row" type="button" data-action="export">${tile('download', 'blue')}<span class="row-body"><strong>Exportar backup</strong><small>Salve uma cópia dos seus dados em JSON</small></span><span class="row-chevron">${icon('chevron', 16)}</span></button><button class="list-row nav-row" type="button" data-action="import">${tile('upload', 'green')}<span class="row-body"><strong>Importar backup</strong><small>Restaure um arquivo do Kito Mobile</small></span><span class="row-chevron">${icon('chevron', 16)}</span></button>`) +
    `<p class="footnote">Kito Mobile 1.2 · Os dados ficam neste aparelho. Entre na conta para sincronizar com o Kito do Windows.</p>`;
}

// ───────────── Conta e sincronização ─────────────
const when = iso => iso ? new Date(iso).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : 'ainda não';
function scheduleSync(delay = 1500) {
  clearTimeout(syncTimer);
  if (isLoggedIn()) syncTimer = setTimeout(() => runSync(), delay);
}
async function runSync({manual = false} = {}) {
  if (!isLoggedIn()) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  const sentRev = rev;
  const state = syncState();
  const dirty = state.dirty;
  try {
    const result = await exchange({base: state.base, dirty, data: dirty ? data : undefined});
    if (result.unchanged || (!result.data && !dirty)) {
      patchSync({base: result.hash ?? state.base, dirty: rev !== sentRev, last: new Date().toISOString(), error: ''});
    } else if (rev === sentRev) {
      data = normalizeData(result.data);
      await persist(false);
      patchSync({base: result.hash, dirty: false, last: new Date().toISOString(), error: ''});
      render();
    } else {
      // Você editou durante a troca: mantém o que está na tela e une na próxima, sem apagar nada.
      patchSync({base: null, dirty: true, last: new Date().toISOString(), error: ''});
      syncAgain = true;
    }
    if (manual) notify('Dados sincronizados.');
  } catch (error) {
    if (error.status === 401) {
      patchSync({token: '', error: 'Sessão expirada. Entre novamente.'});
      notify('Sessão expirada. Entre novamente.');
    } else {
      patchSync({error: error.message || 'Não foi possível sincronizar.'});
      if (manual) notify(syncState().error);
    }
  } finally {
    syncing = false;
    await saveSync(native).catch(() => {});
    if (page === 'account' || page === 'settings') render();
    if (syncAgain) { syncAgain = false; scheduleSync(300); }
  }
}
function renderAccount() {
  const state = syncState();
  const back = `<button class="pill-button" type="button" data-nav="settings">${icon('chevronLeft', 16)}<span>Ajustes</span></button>`;
  if (isLoggedIn()) {
    return largeTitle('Conta', 'Mesmos dados do Kito no computador.', back) +
      group('Conectado', `<div class="list-row">${tile('check', 'green')}<span class="row-body"><strong>${esc(state.email)}</strong><small>${esc(state.server.replace(/^https?:\/\//, ''))}</small></span></div>
        <div class="list-row">${tile('repeat', 'blue')}<span class="row-body"><strong>Última sincronização</strong><small>${esc(when(state.last))}${state.dirty ? ' · alterações pendentes' : ''}</small></span></div>${state.error ? `<p class="form-error" role="alert">${esc(state.error)}</p>` : ''}`,
        '', 'A sincronização é automática ao abrir o app e depois de cada alteração. O computador precisa estar com o Kito aberto, no mesmo Wi-Fi.') +
      group('', `<button class="list-row nav-row" type="button" data-action="sync-now">${tile('repeat', 'blue')}<span class="row-body"><strong>Sincronizar agora</strong></span></button>
        <button class="list-row nav-row" type="button" data-action="sign-out">${tile('trash', 'red')}<span class="row-body"><strong>Sair da conta</strong><small>Os dados continuam neste aparelho</small></span></button>`);
  }
  return largeTitle('Entrar', 'Veja no celular o mesmo que está no computador.', back) +
    `<form class="group" data-login novalidate><div class="inset">
      ${field('server', 'Endereço do computador', 'text', state.server.replace(/^https?:\/\//, ''), 'placeholder="192.168.0.10:4518" autocapitalize="none" autocorrect="off" spellcheck="false" inputmode="url" required')}
      ${field('email', 'E-mail', 'email', state.email, 'autocapitalize="none" autocomplete="username" required')}
      ${field('password', 'Senha', 'password', '', 'autocomplete="current-password" required')}</div>
      ${state.error ? `<p class="form-error" role="alert">${esc(state.error)}</p>` : ''}
      <p class="group-foot">No Kito do computador, abra Configurações → Celular pela rede Wi-Fi, crie a conta e copie o endereço mostrado lá. Celular e computador precisam estar no mesmo Wi-Fi.</p>
      <button class="primary-button" type="submit">Entrar e sincronizar</button></form>`;
}
const PROVIDER_NAMES = {google: 'Google', github: 'GitHub'};
const cloud = createCloudAuth({
  storage: {
    get: async key => (await Preferences.get({key})).value,
    set: async (key, value) => { await Preferences.set({key, value}); }
  },
  openUrl: url => Browser.open({url})
});
const backup = createCloudBackup({
  auth: cloud,
  storage: {
    get: async key => (await Preferences.get({key})).value,
    set: async (key, value) => { await Preferences.set({key, value}); }
  },
  getData: () => data,
  applyData: async value => { data = normalizeData(value); await persist(); render(); }
});
let backupTimer = null;
function scheduleBackup(delay = 4000) {
  clearTimeout(backupTimer);
  if (!cloud.user()) return;
  backupTimer = setTimeout(() => runBackup().catch(() => {}), delay);
}
async function runBackup(choice) {
  const before = JSON.stringify(backup.status());
  const status = await backup.sync(choice);
  if (page === 'settings' && !editor.open && JSON.stringify(status) !== before) render();
  return status;
}
// Senha da cópia: criar, ou digitar a que já protege a cópia da conta.
function openPassphraseGate(mode) {
  if (document.querySelector('.pass-gate')) return;
  const create = mode === 'create';
  const gate = document.createElement('dialog');
  gate.className = 'login-gate pass-gate';
  gate.setAttribute('aria-labelledby', 'pass-title');
  const input = (name, label) => `<label class="gate-field"><span>${label}</span><input type="password" name="${name}" maxlength="200" autocomplete="${create ? 'new-password' : 'current-password'}"></label>`;
  gate.innerHTML = `<form class="gate-card" data-pass-form novalidate><div class="gate-mark" aria-hidden="true"><img src="/kito-mark.png" alt=""></div>
    <h1 id="pass-title">${create ? 'Proteja a sua cópia' : 'Senha da cópia'}</h1>
    <p>${create ? 'Seus dados sobem cifrados com esta senha. Ninguém mais consegue ler. Se esquecer, a cópia da conta não pode ser recuperada.' : 'Digite a senha que você criou para trazer os dados da conta.'}</p>
    ${input('passphrase', create ? 'Crie uma senha (8 caracteres ou mais)' : 'Senha')}${create ? input('again', 'Repita a senha') : ''}
    <p class="gate-error" role="alert" hidden></p>
    <button type="submit" class="primary-button">${create ? 'Salvar com esta senha' : 'Trazer meus dados'}</button>
    ${create ? '' : '<button type="button" class="gate-skip" data-pass="reset">Esqueci a senha</button>'}
    <button type="button" class="gate-skip" data-pass="later">Agora não</button></form>`;
  const form = gate.querySelector('form'), error = gate.querySelector('.gate-error');
  const fail = message => { error.textContent = message; error.hidden = false; };
  const close = () => { gate.close(); gate.remove(); render(); };
  gate.addEventListener('cancel', event => { event.preventDefault(); close(); });
  gate.addEventListener('click', async event => {
    const button = event.target.closest('button[data-pass]');
    if (!button) return;
    event.stopPropagation();
    if (button.dataset.pass === 'later') return close();
    // O confirmAction fica atrás deste diálogo, então a confirmação é um segundo toque.
    if (!button.dataset.sure) { button.dataset.sure = '1'; button.textContent = 'Tocar de novo apaga a cópia da conta'; return; }
    try { await backup.reset(); gate.close(); gate.remove(); openPassphraseGate('create'); }
    catch (reason) { fail(reason.message); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); event.stopPropagation();
    const {passphrase, again} = Object.fromEntries(new FormData(form).entries());
    if (passphrase.length < 8) return fail('Use pelo menos 8 caracteres.');
    if (create && passphrase !== again) return fail('As duas senhas não são iguais.');
    const submit = form.querySelector('[type=submit]'); submit.disabled = true; error.hidden = true;
    try {
      const status = await backup.setPassphrase(passphrase);
      close();
      notify(status.error || (status.conflict ? 'Escolha qual cópia vale.' : 'Sua cópia está protegida.'));
    } catch (reason) { submit.disabled = false; fail(reason.message); }
  });
  document.body.appendChild(gate);
  gate.showModal();
}
// Traz o que está na cópia do PC. A senha pedida é a da cópia do computador.
function openComputerGate() {
  if (document.querySelector('.pass-gate')) return;
  const gate = document.createElement('dialog');
  gate.className = 'login-gate pass-gate';
  gate.setAttribute('aria-labelledby', 'pass-title');
  gate.innerHTML = `<form class="gate-card" novalidate><div class="gate-mark" aria-hidden="true"><img src="/kito-mark.png" alt=""></div>
    <h1 id="pass-title">Dados do computador</h1>
    <p>Digite a senha da cópia criada no Kito para Windows.${hasData(data) ? ' O que está neste celular será trocado.' : ''}</p>
    <label class="gate-field"><span>Senha</span><input type="password" name="passphrase" maxlength="200" autocomplete="current-password"></label>
    <p class="gate-error" role="alert" hidden></p>
    <button type="submit" class="primary-button">${hasData(data) ? 'Trazer e substituir' : 'Trazer'}</button>
    <button type="button" class="gate-skip" data-pass="later">Agora não</button></form>`;
  const form = gate.querySelector('form'), error = gate.querySelector('.gate-error');
  const close = () => { gate.close(); gate.remove(); render(); };
  gate.addEventListener('cancel', event => { event.preventDefault(); close(); });
  gate.addEventListener('click', event => { if (event.target.closest('button[data-pass]')) { event.stopPropagation(); close(); } });
  form.addEventListener('submit', async event => {
    event.preventDefault(); event.stopPropagation();
    const submit = form.querySelector('[type=submit]'); submit.disabled = true; error.hidden = true;
    try {
      await backup.pullComputer(String(new FormData(form).get('passphrase') || ''));
      close();
      notify('Dados do computador no celular.');
      scheduleBackup();
    } catch (reason) { submit.disabled = false; error.textContent = reason.message; error.hidden = false; }
  });
  document.body.appendChild(gate);
  gate.showModal();
}
function backupRows() {
  const status = backup.status();
  if (status.locked) return `<button class="list-row nav-row" type="button" data-action="backup-passphrase"><span class="row-body"><strong>${status.locked === 'create' ? 'Criar senha da cópia' : 'Digitar senha da cópia'}</strong><small>Nada sobe para a conta sem ela.</small></span></button>`;
  if (status.conflict) return `<div class="list-row"><span class="row-body"><strong>Escolha qual cópia vale</strong><small>A conta já tem dados diferentes dos deste aparelho. Nada foi alterado.</small></span></div>
    <button class="list-row nav-row" type="button" data-action="backup-cloud"><span class="row-body"><strong>Usar a cópia da conta</strong></span></button>
    <button class="list-row nav-row" type="button" data-action="backup-local"><span class="row-body"><strong>Manter os dados deste aparelho</strong></span></button>`;
  return `<button class="list-row nav-row" type="button" data-action="backup-now"><span class="row-body"><strong>Salvar agora</strong><small>${esc(status.error || (status.at ? `Última cópia: ${when(status.at)}` : 'Ainda sem cópia.'))}</small></span></button>`;
}
const BRAND_ICONS={
  google:'<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  github:'<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>'
};
const providerButtons = () => ['google', 'github'].map(id => `<button type="button" class="brand-button ${id}" data-action="cloud-signin" data-value="${id}">${BRAND_ICONS[id]}<span>Continuar com o ${PROVIDER_NAMES[id]}</span></button>`).join('');

// Tela de entrada da primeira abertura do app instalado.
const LOGIN_SKIPPED = 'kito.mobile.loginSkipped';
let loginGate = null;
function closeLoginGate() { loginGate?.close(); loginGate?.remove(); loginGate = null; }
// O aviso flutuante fica atrás do diálogo, então o erro aparece dentro dele.
function cloudError(message) {
  const line = loginGate?.querySelector('.gate-error');
  if (!line) return notify(message);
  line.textContent = message; line.hidden = false;
}
async function openLoginGate() {
  if (!native || cloud.user() || (await Preferences.get({key: LOGIN_SKIPPED})).value) return;
  loginGate = document.createElement('dialog');
  loginGate.className = 'login-gate';
  loginGate.setAttribute('aria-labelledby', 'gate-title');
  loginGate.innerHTML = `<div class="gate-card"><div class="gate-mark" aria-hidden="true"><img src="/kito-mark.png" alt=""></div>
    <h1 id="gate-title" tabindex="-1" autofocus>Entre no Kito</h1><p>Use a sua conta para continuar. O Kito não vê a sua senha.</p>
    <div class="gate-buttons">${providerButtons()}</div>
    <p class="gate-error" role="alert" hidden></p>
    <button type="button" class="gate-skip" data-gate="skip">Continuar sem conta</button>
    <p class="gate-legal">Ao continuar, você aceita os <a href="https://github.com/wnd-studio/Kito/blob/main/docs/TERMOS.md" target="_blank" rel="noopener">termos</a> e a <a href="https://github.com/wnd-studio/Kito/blob/main/docs/PRIVACIDADE.md" target="_blank" rel="noopener">privacidade</a>.</p></div>`;
  loginGate.addEventListener('cancel', event => event.preventDefault());
  loginGate.addEventListener('click', async event => {
    // No app, o link abre no navegador do aparelho e a tela de entrada continua aqui.
    const link = event.target.closest('a');
    if (link) { event.preventDefault(); event.stopPropagation(); await openLink(link.href); return; }
    const button = event.target.closest('button');
    if (!button) return;
    event.stopPropagation();
    if (button.dataset.gate === 'skip') { closeLoginGate(); await Preferences.set({key: LOGIN_SKIPPED, value: '1'}); return; }
    try { await cloud.signIn(button.dataset.value); }
    catch (error) { cloudError(error.message || 'Não foi possível abrir o login.'); }
  });
  document.body.appendChild(loginGate);
  loginGate.showModal();
}
function cloudRows() {
  if (!native) return group('Sua conta', '<div class="list-row"><span class="row-body"><strong>Login no app instalado</strong><small>Entrar com Google ou GitHub funciona no app para Android e iPhone.</small></span></div>');
  const user = cloud.user();
  if (user) return group('Sua conta', `<div class="list-row">${tile('check', 'green')}<span class="row-body"><strong>${esc(user.name || user.email)}</strong><small>${esc(user.email)} · ${esc(PROVIDER_NAMES[user.provider] || user.provider)}</small></span></div>
    <button class="list-row nav-row" type="button" data-action="cloud-signout"><span class="row-body"><strong>Sair</strong><small>Os dados continuam neste aparelho</small></span></button>${backupRows()}${isLoggedIn() ? '' : '<button class="list-row nav-row" type="button" data-action="backup-computer"><span class="row-body"><strong>Trazer dados do computador</strong><small>Usa a cópia salva pelo Kito para Windows</small></span></button>'}`, '', 'O Kito guarda uma cópia dos dados deste aparelho na sua conta.');
  return group('Sua conta', `<div class="provider-list">${providerButtons()}</div>`, '', 'Entre para guardar os dados deste aparelho na sua conta.');
}
async function finishCloudLogin(url) {
  try {
    if (!await cloud.handleUrl(url)) return;
    closeLoginGate();
    notify('Você entrou na sua conta.');
    const status = await runBackup();
    render();
    if (status.locked) openPassphraseGate(status.locked);
  } catch (error) {
    cloudError(error.message || 'Não foi possível entrar.');
  }
  Browser.close().catch(() => {});
  if (page === 'settings') render();
}
function accountRow() {
  const state = syncState();
  return group('Computador (Wi-Fi)', `<button class="list-row nav-row" type="button" data-nav="account">${tile('link', isLoggedIn() ? 'green' : 'blue')}<span class="row-body"><strong>${isLoggedIn() ? esc(state.email) : 'Entrar na conta do Kito'}</strong><small>${isLoggedIn() ? `Sincronizado: ${esc(when(state.last))}` : 'Sincronize com o Kito do computador'}</small></span><span class="row-chevron">${icon('chevron', 16)}</span></button>`);
}
document.addEventListener('submit', async event => {
  const loginForm = event.target.closest('form[data-login]');
  if (!loginForm) return;
  event.preventDefault();
  const values = new FormData(loginForm);
  const submit = loginForm.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    const server = normalizeServer(values.get('server'));
    await login({server, email: String(values.get('email') || ''), password: String(values.get('password') || ''), device: native ? 'Celular' : 'Navegador'});
    // Se já há dados neste aparelho, sobem e se unem aos do computador; senão só baixa.
    const hasLocal = ['tasks','routines','transactions','bills','jobs','spaces','shortcuts'].some(key => data[key].length);
    patchSync({dirty: hasLocal, error: ''});
    await saveSync(native);
    render();
    await runSync({manual: true});
  } catch (error) {
    patchSync({error: error.message || 'Não foi possível entrar.'});
    render();
  }
});

function render() {
  applyAppearance();
  const view = {home:renderHome, tasks:renderTasks, routine:renderRoutine, finance:renderFinance,
    more:renderMore, jobs:renderJobs, spaces:renderSpaces, shortcuts:renderShortcuts, settings:renderSettings, account:renderAccount};
  main.innerHTML = (view[page] || renderHome)();
  motion.afterRender(main, {view: page, entering: renderedPage !== page});
  renderedPage = page;
  const activeTab = navigation.some(([key]) => key === page) ? page : 'more';
  tabs.innerHTML = navigation.map(([key,label,glyph]) => `<button class="tab ${activeTab === key ? 'active' : ''}" type="button" data-nav="${key}" ${activeTab === key ? 'aria-current="page"' : ''}>${icon(glyph, 24)}<span>${label}</span></button>`).join('');
  headerTitle.textContent = pages[page] || 'Kito';
  observeTitle();
}

// O título compacto aparece no cabeçalho quando o título grande sai da tela (padrão iOS).
let titleObserver;
function observeTitle() {
  titleObserver?.disconnect();
  const title = main.querySelector('.large-title');
  if (!title || !('IntersectionObserver' in window)) { header.classList.remove('scrolled'); return; }
  titleObserver = new IntersectionObserver(([entry]) => header.classList.toggle('scrolled', !entry.isIntersecting), {rootMargin: '-60px 0px 0px 0px'});
  titleObserver.observe(title);
}

// ───────────── Editor (sheet) ─────────────
const field = (name, label, type = 'text', value = '', extra = '') => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const select = (name, label, options, selected) => `<label class="field"><span>${label}</span><select name="${name}">${options.map(([value,title]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${title}</option>`).join('')}</select></label>`;
function categoryPicker(type, selected) {
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const chosen = list.some(item => item.name === selected) ? selected : DEFAULT_CATEGORY[type];
  return `<fieldset class="category-picker" id="category-picker"><legend>Categoria</legend><div class="category-grid">${list.map(item => `<label class="category-option"><input type="radio" name="category" value="${esc(item.name)}" ${item.name === chosen ? 'checked' : ''}>${categoryTile(item)}<span>${esc(item.name)}</span></label>`).join('')}</div></fieldset>`;
}
function typeSwitch(selected) {
  return `<div class="segmented type-switch" role="radiogroup" aria-label="Tipo de lançamento"><label class="${selected === 'expense' ? 'selected' : ''}"><input type="radio" name="type" value="expense" ${selected === 'expense' ? 'checked' : ''}>Despesa</label><label class="${selected === 'income' ? 'selected' : ''}"><input type="radio" name="type" value="income" ${selected === 'income' ? 'checked' : ''}>Entrada</label></div>`;
}
function editorFields(kind, current) {
  const value = (key, fallback = '') => current?.[key] ?? fallback;
  const name = label => field('title', label, 'text', value('title'), 'required maxlength="100" autocomplete="off"');
  const amount = field('amount', 'Valor (R$)', 'text', current ? (current.amount_cents / 100).toFixed(2).replace('.', ',') : '', 'required inputmode="decimal" placeholder="0,00" autocomplete="off"');
  switch (kind) {
    case 'tasks': return `<div class="form-group">${name('Nome')}${field('due_on','Prazo','date',value('due_on'))}</div>`;
    case 'routines': return `<div class="form-group">${name('Atividade')}${field('time','Horário','time',value('time'))}</div>`;
    case 'transactions': {
      const type = value('type', 'expense');
      return `${typeSwitch(type)}<div class="form-group">${name('Descrição')}${amount}${field('occurred_on','Data','date',value('occurred_on', today()),'required')}</div>${categoryPicker(type, value('category'))}`;
    }
    case 'bills': return `<div class="form-group">${name('Conta')}${amount}${field('due_on','Vencimento','date',value('due_on',today()),'required')}<label class="field toggle-field"><span>Repetir todo mês</span><input name="repeat" type="checkbox" class="switch" ${value('repeat',false) ? 'checked' : ''}></label></div>`;
    case 'jobs': return `<div class="form-group">${name('Cargo')}${field('company','Empresa','text',value('company'),'maxlength="100"')}${field('url','Link da vaga','url',value('url'),'placeholder="https://"')}${select('status','Situação', JOB_STATUSES.map(status => [status, jobStatus[status][0]]),value('status','saved'))}</div><div class="form-group">${field('match_score','Aderência (0–100)','number',value('match_score') ?? '','min="0" max="100" step="1" inputmode="numeric" placeholder="Opcional"')}${field('match_reason','Por que combina','text',value('match_reason'),'maxlength="200" placeholder="Opcional"')}</div>`;
    case 'spaces': return `<div class="form-group">${name('Nome')}</div><div class="form-group"><label class="field stacked"><span>Nota</span><textarea name="note" maxlength="4000" rows="4">${esc(value('note'))}</textarea></label><label class="field stacked"><span>Checklist</span><textarea name="items" rows="4" maxlength="3000" placeholder="Um item por linha">${esc((value('items',[])).map(item => item.text).join('\n'))}</textarea></label></div><div class="form-group">${field('link_title','Nome do link','text',value('links',[])[0]?.title,'maxlength="100"')}${field('link_url','Endereço','url',value('links',[])[0]?.url,'placeholder="https://"')}</div>`;
    case 'shortcuts': return `<div class="form-group">${name('Nome')}${field('url','Endereço','url',value('url'),'required placeholder="https://"')}</div>`;
    default: return `<div class="form-group">${name('Nome')}</div>`;
  }
}
function openEditor(kind, id = null) {
  const existing = id === null ? null : data[kind].find(entry => entry.id === id);
  if (id !== null && !existing) return;
  draftEditor = {kind, id};
  const noun = kindNames[kind] || 'item';
  document.querySelector('#editor-title').textContent = existing ? `Editar ${noun}` : `Nov${kindGender[kind] || 'o'} ${noun}`;
  editorFieldsBox.innerHTML = editorFields(kind, existing) + (existing ? `<button type="button" class="delete-button" data-remove="${kind}" data-id="${existing.id}">${icon('trash', 17)} Excluir ${esc(noun)}</button>` : '');
  editor.showModal();
  editor.querySelector('input:not([type=checkbox]):not([type=radio])')?.focus();
}
const closeEditor = () => { if (editor.open) editor.close(); };
motion.flingToClose(editor, editor.querySelector('.sheet-bar'), closeEditor);
editor.addEventListener('close', () => { draftEditor = null; editorFieldsBox.innerHTML = ''; });
editor.addEventListener('click', event => { if (event.target === editor) closeEditor(); });
editorFieldsBox.addEventListener('change', event => {
  const input = event.target;
  if (input.name === 'type' && input.type === 'radio') {
    editorFieldsBox.querySelectorAll('.type-switch label').forEach(label => label.classList.toggle('selected', label.contains(input)));
    const picker = editorFieldsBox.querySelector('#category-picker');
    if (picker) picker.outerHTML = categoryPicker(input.value, '');
  }
});

function editorValues(kind, formData, existing) {
  const title = String(formData.get('title') || '').trim();
  if (!title || title.length > 100) throw Error('Informe um nome de até 100 caracteres.');
  const values = {title};
  if (kind === 'tasks') {
    values.due_on = String(formData.get('due_on') || '');
    if (!existing) values.done = false;
  }
  if (kind === 'routines') values.time = String(formData.get('time') || '');
  if (['transactions','bills'].includes(kind)) {
    values.amount_cents = parseCents(formData.get('amount'));
    if (kind === 'transactions') {
      values.type = String(formData.get('type') || 'expense');
      values.occurred_on = String(formData.get('occurred_on'));
      if (!['income','expense'].includes(values.type) || !/^\d{4}-\d{2}-\d{2}$/.test(values.occurred_on)) throw Error('Dados da movimentação inválidos.');
      const list = values.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      const category = String(formData.get('category') || '');
      values.category = list.some(item => item.name === category) ? category : DEFAULT_CATEGORY[values.type];
    } else {
      values.due_on = String(formData.get('due_on'));
      values.repeat = formData.has('repeat');
      if (!values.due_on) throw Error('Informe o vencimento.');
    }
  }
  if (kind === 'jobs') {
    values.company = String(formData.get('company') || '').trim().slice(0, 100);
    values.url = String(formData.get('url') || '').trim();
    if (values.url) values.url = safeUrl(values.url);
    values.status = String(formData.get('status'));
    if (!JOB_STATUSES.includes(values.status)) throw Error('Situação inválida.');
    const rawScore = String(formData.get('match_score') ?? '').trim();
    if (rawScore) {
      const score = Number(rawScore);
      if (!Number.isInteger(score) || score < 0 || score > 100) throw Error('A aderência deve ser um número inteiro de 0 a 100.');
      values.match_score = score;
    } else values.match_score = null;
    values.match_reason = String(formData.get('match_reason') || '').trim().slice(0, 200);
  }
  if (kind === 'spaces') {
    values.note = String(formData.get('note') || '').trim().slice(0,4000);
    const lines = String(formData.get('items') || '').split('\n').map(line => line.trim()).filter(Boolean).slice(0,60);
    const old = existing?.items || [];
    values.items = lines.map(text => ({text: text.slice(0,150), done: Boolean(old.find(item => item.text === text)?.done)}));
    const linkTitle = String(formData.get('link_title') || '').trim().slice(0,100);
    const linkUrl = String(formData.get('link_url') || '').trim();
    values.links = linkUrl ? [{title:linkTitle || linkUrl, url:safeUrl(linkUrl)}] : [];
  }
  if (kind === 'shortcuts') values.url = safeUrl(formData.get('url'));
  return values;
}

async function confirmAction(message, actionLabel = 'Excluir') {
  document.querySelector('#confirm-text').textContent = message;
  confirmDialog.querySelector('[data-confirm="yes"]').textContent = actionLabel;
  confirmDialog.showModal();
  return new Promise(resolve => {
    function answer(event) {
      const button = event.target.closest('[data-confirm]');
      if (!button && event.target !== confirmDialog) return;
      cleanup();
      confirmDialog.close();
      resolve(button?.dataset.confirm === 'yes');
    }
    function cancelled() {
      cleanup();
      resolve(false);
    }
    function cleanup() {
      confirmDialog.removeEventListener('click', answer);
      confirmDialog.removeEventListener('cancel', cancelled);
    }
    confirmDialog.addEventListener('click', answer);
    confirmDialog.addEventListener('cancel', cancelled);
  });
}
async function openLink(raw) {
  try {
    const url = safeUrl(raw);
    if (native) await Browser.open({url});
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (error) { notify(error.message || 'Não foi possível abrir o link.'); }
}
async function exportData() {
  try {
    const filename = `kito-backup-${today()}.json`;
    const content = JSON.stringify(normalizeData(data), null, 2);
    if (native) {
      const file = await Filesystem.writeFile({path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8});
      await Share.share({title:'Backup Kito', text:'Seu backup do Kito Mobile', url: file.uri, dialogTitle:'Salvar ou compartilhar backup'});
    } else {
      const file = new Blob([content], {type:'application/json'});
      const shared = new File([file], filename, {type:'application/json'});
      // iPhone: o menu de compartilhar salva em Arquivos; o download direto não funciona no app instalado.
      if (navigator.canShare?.({files:[shared]})) {
        try { await navigator.share({files:[shared], title:'Backup Kito'}); notify('Backup preparado.'); return; }
        catch (error) { if (error?.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
    notify('Backup preparado.');
  } catch (error) { notify(error.message || 'Falha ao criar backup.'); }
}
async function importData() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw Error('O backup excede 5 MB.');
      const imported = normalizeData(JSON.parse(await file.text()));
      if (!await confirmAction('A importação substitui os registros atuais deste aparelho.', 'Substituir dados')) return;
      const done = await mutate(() => { data = imported; });
      if (done) notify('Backup restaurado.');
    } catch (error) { notify(error.message || 'Não foi possível importar o arquivo.'); }
  }, {once:true});
  input.click();
}
function navigate(destination) {
  if (!pages[destination]) return;
  const changed = destination !== page;
  page = destination;
  render();
  window.scrollTo(0, 0);
  if (changed) {
    main.classList.remove('page-enter');
    void main.offsetWidth;
    main.classList.add('page-enter');
  }
}
document.addEventListener('click', async event => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.close !== undefined) { closeEditor(); return; }
  if (target.dataset.nav) {
    navigate(target.dataset.nav);
    // A página nasce do cartão tocado.
    if (target.matches('.summary-card, .balance-card')) { main.classList.remove('page-enter'); motion.grow(main); }
    return;
  }
  if (target.dataset.add) { openEditor(target.dataset.add); return; }
  if (target.dataset.edit) { openEditor(target.dataset.edit, Number(target.dataset.id)); return; }
  if (target.dataset.open) { await openLink(target.dataset.open); return; }
  if (target.dataset.monthStep) {
    financeMonth = shiftMonth(financeMonth, Number(target.dataset.monthStep) > 0 ? 1 : -1);
    render();
    return;
  }
  if (target.dataset.appearance) {
    const selected = target.dataset.appearance;
    if (APPEARANCES.includes(selected)) await mutate(() => { data.settings.appearance = selected; });
    return;
  }
  if (target.dataset.accent) {
    const selected = target.dataset.accent;
    if (ACCENTS.includes(selected)) await mutate(() => { data.settings.accent = selected; });
    return;
  }
  if (target.dataset.action === 'sync-now') { await runSync({manual: true}); return; }
  if (target.dataset.action === 'backup-computer') { openComputerGate(); return; }
  if (target.dataset.action === 'backup-passphrase') { openPassphraseGate(backup.status().locked || 'unlock'); return; }
  if (target.dataset.action === 'backup-now' || target.dataset.action === 'backup-cloud' || target.dataset.action === 'backup-local') {
    const choice = {'backup-cloud': 'cloud', 'backup-local': 'local'}[target.dataset.action];
    if (choice === 'cloud' && !await confirmAction('Os dados deste aparelho serão trocados pelos da conta.', 'Trocar')) return;
    if (choice === 'local' && !await confirmAction('A cópia da conta será substituída pelos dados deste aparelho.', 'Substituir')) return;
    const status = await runBackup(choice);
    render(); notify(status.error || (status.conflict ? 'Escolha qual cópia vale.' : 'Cópia na conta atualizada.')); return;
  }
  if (target.dataset.action === 'cloud-signin') {
    try { await cloud.signIn(target.dataset.value); }
    catch (error) { notify(error.message || 'Não foi possível abrir o login.'); }
    return;
  }
  if (target.dataset.action === 'cloud-signout') {
    if (!await confirmAction('Os dados continuam neste aparelho.', 'Sair')) return;
    await backup.forget(); await cloud.signOut(); render(); notify('Você saiu da conta.'); return;
  }
  if (target.dataset.action === 'sign-out') {
    if (!await confirmAction('Os dados continuam neste aparelho, mas deixam de sincronizar.', 'Sair')) return;
    await logout(); await saveSync(native); render(); notify('Você saiu da conta.'); return;
  }
  if (target.dataset.action === 'export') { await exportData(); return; }
  if (target.dataset.action === 'import') { await importData(); return; }
  if (target.dataset.toggle) {
    const type = target.dataset.toggle;
    const id = Number(target.dataset.id);
    await mutate(() => {
      if (type === 'tasks') {
        const item = data.tasks.find(entry => entry.id === id);
        if (item) item.done = !item.done;
      } else if (type === 'routines') {
        const key = `${today()}:${id}`;
        if (data.routineDays[key]) delete data.routineDays[key]; else data.routineDays[key] = true;
      } else if (type === 'bills') {
        const selected = /^\d{4}-\d{2}$/.test(target.dataset.month || '') ? target.dataset.month : month();
        const key = `${selected}:${id}`;
        if (data.billPayments[key]) delete data.billPayments[key]; else data.billPayments[key] = true;
      }
    });
    const marked = main.querySelector(`[data-toggle="${type}"][data-id="${id}"].checked`);
    motion.pop(marked);
    // Pico e fim: fechar o dia merece uma confirmação própria, sem festa.
    if (marked && type === 'tasks' && data.tasks.every(item => item.done)) notify('Tudo feito por hoje.');
    if (marked && type === 'routines' && data.routines.every(item => data.routineDays[`${today()}:${item.id}`])) notify('Rotina de hoje completa.');
    return;
  }
  if (target.dataset.remove) {
    const {remove:kind} = target.dataset;
    const id = Number(target.dataset.id);
    const item = data[kind]?.find(entry => entry.id === id);
    closeEditor();
    if (!item || !await confirmAction(`“${item.title}” será excluído deste aparelho.`)) return;
    await motion.leave(main.querySelector(`[data-edit="${kind}"][data-id="${id}"]`)?.closest('.list-row'));
    if (await mutate(() => { data[kind] = data[kind].filter(entry => entry.id !== id); })) notify('Registro excluído.');
  }
});
document.addEventListener('change', async event => {
  const input = event.target.closest('[data-space-check]');
  if (!input) return;
  const id = Number(input.dataset.spaceCheck);
  const index = Number(input.dataset.index);
  await mutate(() => {
    const space = data.spaces.find(item => item.id === id);
    if (space?.items?.[index]) space.items[index].done = input.checked;
  });
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!draftEditor) return;
  const {kind, id} = draftEditor;
  const item = id === null ? null : data[kind].find(entry => entry.id === id);
  const submit = form.querySelector('[type=submit]');
  try {
    const values = editorValues(kind, new FormData(form), item);
    submit.disabled = true;
    if (kind === 'transactions') financeMonth = values.occurred_on.slice(0, 7);
    const done = await mutate(() => {
      if (item) Object.assign(item, values);
      else newEntry(data, kind, values);
    });
    if (done) { closeEditor(); notify('Salvo.'); }
  } catch (error) { notify(error.message || 'Verifique os campos.'); }
  finally { submit.disabled = false; }
});

async function start() {
  try {
    const saved = native ? (await Preferences.get({key:storageKey})).value : localStorage.getItem(storageKey);
    if (saved) data = normalizeData(JSON.parse(saved));
  } catch (error) {
    main.innerHTML = `<div class="startup-error"><h1>Não foi possível ler os dados</h1><p>O armazenamento local precisa ser recuperado antes de continuar. Seus dados não foram alterados.</p></div>`;
    console.error('Kito storage load failed', error);
    return;
  }
  await loadSync(native);
  if (native) await cloud.load().catch(() => null);
  render();
  openLoginGate().catch(() => {});
  backup.load().then(() => scheduleBackup(2000)).catch(() => {});
  if (native) {
    App.addListener('appUrlOpen', ({url}) => finishCloudLogin(url));
    App.getLaunchUrl().then(launch => { if (launch?.url) finishCloudLogin(launch.url); }).catch(() => {});
  }
  const boot = document.getElementById('boot');
  if (boot) { boot.classList.add('is-done'); setTimeout(() => boot.remove(), 400); }
  runSync();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { runSync(); scheduleBackup(500); } });
  setInterval(() => { if (!document.hidden) runSync(); }, 90000);
  if (native && Capacitor.getPlatform() === 'android') {
    App.addListener('backButton', () => {
      if (editor.open) closeEditor();
      else if (confirmDialog.open) confirmDialog.close();
      else if (page !== 'home') navigate(navigation.some(([key]) => key === page) ? 'home' : 'more');
      else App.minimizeApp();
    });
  }
}
start();

// No iPhone o Kito roda como app instalado pela tela de início (PWA). O service worker só vale em https ou localhost.
if (!native && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Kito offline indisponível', error)));
}
