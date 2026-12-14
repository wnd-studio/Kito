const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const csrf = $('meta[name="csrf-token"]').content;
const main = $('#main-content');
const dialogBackdrop = $('#dialog-backdrop');
const state = { view: 'overview', calMonth: null, calDay: null, hub: null, banking: null, jobs: [], counts: {}, activity: null, pc: null, jobFilter: 'all', jobSearch: '',
  bankSearch: '', bankDirection: 'all', bankLoadError: false, bankSyncError: null,
  bankExpanded: { connections: false, movements: false }, settingsSection: 'geral', openDetails: new Set(), bankShowAll: false, financeShowAll: false, mailStatus: null, mailThreads: [], mailThread: null,
  mailSearch: '', mailFilter: 'all', mailDraft: '', mailError: '', mailLoading: false,
  mailConnecting: false, mailCancelling: false, mailNotice: '', mailSelectedId: '', mailThreadLoading: false,
  startup: null, startupError: '', updates: null, updateError: '', updateChecking: false,
  financeCurrent: null, financePrevious: null, financeNext: null, financeOverview: null, financeMonth: null, financeRange: 'month', financeCategory: '',
  financeLoading: false, financeError: '', assistant: { configured: false, draft: '', busy: false, turns: [] }, resumeFolder: '', lastSearch: null };

async function checkKitoUpdates({manual=false}={}) {
  if(!window.wndWindow?.checkUpdates || state.updateChecking)return;
  state.updateChecking=true;
  if(manual && state.hub)render();
  try {
    state.updates=await window.wndWindow.checkUpdates();
    state.updateError='';
  } catch(error) {
    state.updateError='Não foi possível consultar o GitHub. Confira sua conexão e tente novamente.';
    if(manual)toast(state.updateError,'error');
  } finally {
    state.updateChecking=false;
    if(state.hub)render();
  }
}
if(window.wndWindow?.checkUpdates){
  setTimeout(()=>checkKitoUpdates(),4000);
  setInterval(()=>checkKitoUpdates(),60*60*1000);
}

if (window.wndCloud) window.wndCloud.status().then(cloud => { state.cloud = cloud; if (state.view === 'settings') render(); refreshBackup(); }).catch(() => {});
if (window.wndCloud) setInterval(() => { if (state.view === 'settings' && state.cloud?.user) refreshBackup(); }, 15000);
if (window.wndWindow?.startupStatus) {
  window.wndWindow.startupStatus().then(status => {
    state.startup = status;
    if (state.view === 'settings' && state.hub) render();
  }).catch(error => {
    state.startupError = error.message;
    if (state.view === 'settings' && state.hub) render();
  });
}

// Ícones de linha no espírito do SF Symbols: grade 24, traço uniforme, cantos arredondados.
const paths = {
  overview: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  today: '<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4"/><circle cx="12" cy="15" r="2.2"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.2 2.6 2.6 5-5.3"/>',
  checklist: '<path d="m3.8 6.2 1.6 1.6 2.8-3M3.8 12.7l1.6 1.6 2.8-3M11 6.5h9M11 13h9M11 19.5h9M4.5 19.5h2"/>',
  calendar: '<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4"/>',
  repeat: '<path d="M17 3.5 20 6.5l-3 3M4 11V9.5a3 3 0 0 1 3-3h13M7 20.5 4 17.5l3-3M20 13v1.5a3 3 0 0 1-3 3H4"/>',
  wallet: '<path d="M19 7.5V6a2 2 0 0 0-2-2H6a2.5 2.5 0 0 0 0 5h13a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 20H6a2.5 2.5 0 0 1-2.5-2.5v-11"/><circle cx="16.5" cy="14.5" r="1.2"/>',
  folder: '<path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.6l2 2.2H18a2.5 2.5 0 0 1 2.5 2.5V17a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17Z"/>',
  monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M9 20.5h6M12 17v3.5"/>',
  link: '<path d="M10.5 13.5a4.6 4.6 0 0 0 6.5 0l2.2-2.2a4.6 4.6 0 0 0-6.5-6.5l-1 1M13.5 10.5a4.6 4.6 0 0 0-6.5 0l-2.2 2.2a4.6 4.6 0 0 0 6.5 6.5l1-1"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h3M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.4A7.5 7.5 0 0 0 7 6.4l-2.4-.9-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.4h4l.4-2.4a7.5 7.5 0 0 0 2.6-1.5l2.4.9 2-3.4Z"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4v5h-5"/>',
  arrow: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sparkle: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18l-1.8-5.4-5.7-1.8L10.2 9z"/><path d="M18.5 3.5v3M17 5h3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2M6.5 7l.8 11.5A2 2 0 0 0 9.3 20.5h5.4a2 2 0 0 0 2-1.9L17.5 7M10.2 11v5.5M13.8 11v5.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  shield: '<path d="M12 3 5 5.8v5.4c0 4.4 3 7.8 7 9.8 4-2 7-5.4 7-9.8V5.8Z"/><path d="m9.2 12 2 2 3.8-4"/>',
  inbox: '<path d="M3.5 13.5 6 5.5A2 2 0 0 1 7.9 4h8.2A2 2 0 0 1 18 5.5l2.5 8V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M3.5 13.5h4.5l1.5 2.5h5l1.5-2.5h4.5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/>',
  activity: '<path d="M3 12h3.5l2.5-6 5 12 2.5-6H21"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.5 4.5"/>',
  spark: '<path d="M12 3.5c.6 3.9 1.8 5.1 5.5 5.7v.6c-3.7.6-4.9 1.8-5.5 5.7h-.4c-.6-3.9-1.8-5.1-5.6-5.7v-.6c3.8-.6 5-1.8 5.6-5.7Z"/><path d="M18 15.5c.3 1.7.8 2.2 2.5 2.5-1.7.3-2.2.8-2.5 2.5-.3-1.7-.8-2.2-2.5-2.5 1.7-.3 2.2-.8 2.5-2.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
  note: '<path d="M6 3.5h8.5L19 8v11a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1-1.5Z"/><path d="M14 3.5V8.5h5M8.5 12.5h7M8.5 16h5"/>',
  // finanças
  fork: '<path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v6M16.5 21V3c-2 1.2-3 3.8-3 7v3h3"/>',
  tv: '<rect x="3" y="5" width="18" height="12.5" rx="2.5"/><path d="M8 21h8M10.2 8.8v5.4L15 11.5Z"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 18.5Z"/>',
  house: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h3.5v-6h3v6H17a1.5 1.5 0 0 0 1.5-1.5V9.5"/>',
  car: '<path d="M5 16.5V12l1.8-4.4A2 2 0 0 1 8.7 6.3h6.6a2 2 0 0 1 1.9 1.3L19 12v4.5"/><path d="M3.5 12h17v4.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5ZM6 18v2M18 18v2"/><circle cx="7.5" cy="15" r=".8"/><circle cx="16.5" cy="15" r=".8"/>',
  heart: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z"/>',
  book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5ZM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5Z"/>',
  bag: '<path d="M5.5 8h13l-1 11.2a1.5 1.5 0 0 1-1.5 1.3H8a1.5 1.5 0 0 1-1.5-1.3Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
  receipt: '<path d="M6 3.5h12v17l-2.5-1.5-2 1.5-1.5-1.5-1.5 1.5-2-1.5L6 20.5Z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  dots: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  transfer: '<path d="M4 8.5h14.5M15 5l3.5 3.5L15 12M20 15.5H5.5M9 12l-3.5 3.5L9 19"/>',
  arrowDown: '<path d="M12 4.5v15M6 13.5l6 6 6-6"/>',
  arrowUp: '<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>',
  income: '<path d="M17.5 6.5 6.5 17.5M6.5 9v8.5H15"/>',
  expense: '<path d="M6.5 17.5 17.5 6.5M9 6.5h8.5V15"/>',
  chart: '<path d="M4 20.5h16"/><rect x="5.5" y="12" width="3" height="6" rx="1"/><rect x="10.5" y="7" width="3" height="11" rx="1"/><rect x="15.5" y="4" width="3" height="14" rx="1"/>',
  pie: '<path d="M11 3.6A8.5 8.5 0 1 0 20.4 13H11Z"/><path d="M14 3.5a7 7 0 0 1 6.5 6.5H14Z"/>',
  trendUp: '<path d="m3.5 16.5 5.5-5.5 4 4 7-7.5M15 7.5h5v5"/>',
  trendDown: '<path d="m3.5 7.5 5.5 5.5 4-4 7 7.5M15 16.5h5v-5"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  bank: '<path d="M3.5 9 12 4l8.5 5M5 9v8.5M9.5 9v8.5M14.5 9v8.5M19 9v8.5M3.5 20h17"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  coins: '<ellipse cx="9" cy="7" rx="5.5" ry="2.5"/><path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5S14.5 12.4 14.5 11V7M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5 1.2 0 2.3-.2 3.2-.5"/><ellipse cx="16" cy="14.5" rx="4.5" ry="2"/><path d="M11.5 14.5v3c0 1.1 2 2 4.5 2s4.5-.9 4.5-2v-3"/>',
  briefcaseSearch: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7"/><circle cx="11.5" cy="13" r="2.5"/><path d="m13.4 14.9 1.8 1.8"/>',
};
function icon(key, size=18) { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]||paths.overview}</svg>`; }
$$('[data-icon]').forEach(el => {el.innerHTML=icon(el.dataset.icon,el.closest('.topbar')?19:18);});

if (window.wndWindow) {
  $$('[data-window-action]').forEach(button => {
    button.addEventListener('click', () => window.wndWindow[button.dataset.windowAction]());
  });
  const maximizeButton = $('[data-window-action="maximize"]');
  const updateMaximize = maximized => {
    maximizeButton.classList.toggle('is-maximized', maximized);
    maximizeButton.setAttribute('aria-label', maximized ? 'Restaurar janela' : 'Maximizar janela');
    maximizeButton.title = maximized ? 'Restaurar' : 'Maximizar';
  };
  window.wndWindow.onMaximizedChange(updateMaximize);
  window.wndWindow.isMaximized().then(updateMaximize).catch(() => {});
}

const labels = {overview:'Hoje',vagas:'Vagas & propostas',correio:'Correio',health:'Saúde',tasks:'Tarefas',routine:'Rotina',calendar:'Calendário',finance:'Finanças',pc:'Meu PC',shortcuts:'Atalhos',spaces:'Espaços',settings:'Configurações'};
const moduleLabels = {health:'Saúde',calendar:'Calendário',tasks:'Tarefas',routine:'Rotina',finance:'Finanças',pc:'Meu PC',shortcuts:'Atalhos'};
// Fontes de vagas aceitas pelo backend (job-preferences.mjs → JOB_SOURCE_IDS).
const JOB_SOURCES = [['remotive','Remotive','Remoto, áreas variadas'],['arbeitnow','Arbeitnow','Europa e remoto'],['remoteok','Remote OK','Remoto, tecnologia e design'],['jobicy','Jobicy','Remoto internacional'],['himalayas','Himalayas','Remoto, busca pelas suas palavras-chave'],['weworkremotely','We Work Remotely','Remoto, design, marketing e tecnologia'],['workingnomads','Working Nomads','Remoto, áreas variadas'],['remotar','Remotar','Vagas remotas e híbridas do Brasil']];
const DEFAULT_REMOTE_ELIGIBILITY = 'worldwide, anywhere, global, brazil, brasil, latam, latin america, south america, americas';
// Aparência e cor de destaque são escolhas separadas, como nos Ajustes do sistema.
const themes = {
  auto: {label:'Automático', detail:'Acompanha o Windows'},
  light: {label:'Claro', detail:'Para ambientes iluminados'},
  dark: {label:'Escuro', detail:'Menos brilho à noite'}
};
const accents = {kito:'Kito', blue:'Azul', purple:'Roxo', orange:'Laranja', graphite:'Grafite'};
const readPreference = key => { try { return localStorage.getItem(key); } catch { return null; } };
const writePreference = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
// Converte a escolha única das versões anteriores (tema com cor embutida).
const legacyTheme = {original:['auto','kito'], light:['light','kito'], midnight:['dark','blue'], graphite:['dark','graphite']}[readPreference('kito.theme')];
let activeTheme = Object.hasOwn(themes, readPreference('kito.appearance')) ? readPreference('kito.appearance') : legacyTheme?.[0] || 'auto';
let activeAccent = Object.hasOwn(accents, readPreference('kito.accent')) ? readPreference('kito.accent') : legacyTheme?.[1] || 'kito';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function syncThemeColor() {
  const dark = activeTheme === 'dark' || (activeTheme === 'auto' && darkQuery.matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#161618' : '#f2f2f7');
}
function applyTheme(theme) {
  if (!Object.hasOwn(themes, theme)) return;
  activeTheme = theme;
  document.documentElement.dataset.theme = theme;
  writePreference('kito.appearance', theme);
  syncThemeColor();
}
function applyAccent(accent) {
  if (!Object.hasOwn(accents, accent)) return;
  activeAccent = accent;
  document.documentElement.dataset.accent = accent;
  writePreference('kito.accent', accent);
}
darkQuery.addEventListener?.('change', syncThemeColor);
applyTheme(activeTheme);
applyAccent(activeAccent);
const statuses = {pending_review:'Aguardando revisão',approved:'Aprovada',submitting:'Em processamento',rejected:'Rejeitada',submitted:'Enviada',needs_action:'Ação necessária',failed:'Falha no envio'};
const escapeHTML = val => String(val??'').replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const text = val => escapeHTML(val||'—');
const money = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((Number(cents)||0)/100);
let hideBalances = localStorage.getItem('kito.hideBalances') === 'true';
const displayMoney = cents => hideBalances ? '••••••' : money(cents);
const compactMoney = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:1}).format((Number(cents)||0)/100);
const bankMoney = (cents, currency='BRL') => {
  if(cents==null)return '—';
  try{return new Intl.NumberFormat('pt-BR',{style:'currency',currency}).format(Number(cents)/100);}
  catch{return `${(Number(cents)/100).toLocaleString('pt-BR',{minimumFractionDigits:2})} ${escapeHTML(currency)}`;}
};
const displayBankMoney = (cents, currency='BRL') => hideBalances ? '••••••' : bankMoney(cents, currency);
const balanceButton = () => `<button type="button" class="button outline balance-visibility" data-action="toggle-balance-visibility" aria-pressed="${hideBalances}" aria-label="${hideBalances?'Mostrar':'Ocultar'} valores financeiros">${icon('shield',15)} ${hideBalances?'Mostrar valores':'Ocultar valores'}</button>`;
const fmtDate = date => date?new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(`${date.slice(0,10)}T12:00:00`)):'Sem data';
const fmtTime = date => date?new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(date)):'—';
const fmtJobAdded = value => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(date).replace(', ', ' às ')
    : 'Data indisponível';
};
const localDay = () => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const percent = (n,max) => max?Math.round(n/max*100):0;
const button = (label, action, iconName='plus', cls='button primary') => `<button class="${cls}" data-action="${action}">${icon(iconName,16)}<span>${label}</span></button>`;
const empty = (heading,description,act='',label='') => `<div class="empty-state"><span class="empty-art">${icon('spark',24)}</span><h3>${heading}</h3><p>${description}</p>${act?button(label,act,'plus','button subtle'):''}</div>`;
// Etapas do funil depois do envio ('' = aguardando resposta). Ver STAGES em core.mjs.
const STAGES = [['','Aguardando resposta'],['replied','Respondeu'],['interview','Entrevista'],['offer','Proposta'],['closed','Encerrada']];
const stageLabel = stage => STAGES.find(([id])=>id===(stage||''))?.[1]||'Aguardando resposta';
const statusBadge = (status,stage='') => status==='submitted'&&stage
  ? `<span class="status status-stage-${escapeHTML(stage)}"><span></span>${stageLabel(stage)}</span>`
  : `<span class="status status-${escapeHTML(status)}"><span></span>${statuses[status]||'Sem status'}</span>`;
const daysSince = iso => Math.max(0,Math.floor((Date.now()-Date.parse(iso))/86400000));
const followUpDue = j => j.status==='submitted'&&j.follow_up_due_at&&Date.parse(j.follow_up_due_at)<=Date.now();
const note = label => `<span class="tiny-note">${label}</span>`;
// Contagem com singular/plural: plural(1,'conversa','conversas') → "1 conversa".
const plural = (n, one, many) => `${Number(n)||0} ${Number(n)===1?one:many}`;
const cardHeading = (title,side='') => `<div class="card-heading"><h2>${title}</h2>${side}</div>`;

// ── Componentes reutilizáveis do sistema visual ──
// Tons disponíveis: red, orange, yellow, green, mint, teal, cyan, blue, indigo, purple, pink, brown, gray, accent.
const TONES = new Set(['red','orange','yellow','green','mint','teal','cyan','blue','indigo','purple','pink','brown','gray','accent']);
const toneClass = tone => `tone-${TONES.has(tone)?tone:'gray'}`;
// Ícone em bloco colorido (assinatura do Kito). size: '' (30px), 'sm' (22px), 'lg' (40px); round=true para círculo.
const iconTile = (name, tone='gray', {size='', round=false}={}) =>
  `<span class="icon-tile ${toneClass(tone)}${size?` ${size}`:''}${round?' round':''}" aria-hidden="true">${icon(name,18)}</span>`;
// Ícone e tom de cada categoria financeira (mesmos nomes de bank-insights.mjs).
const categoryVisuals = {
  'Alimentação':{icon:'fork',tone:'orange'}, 'Entretenimento':{icon:'tv',tone:'pink'},
  'Assinaturas e serviços':{icon:'cloud',tone:'indigo'}, 'Moradia':{icon:'house',tone:'brown'},
  'Transporte':{icon:'car',tone:'blue'}, 'Saúde':{icon:'heart',tone:'red'}, 'Educação':{icon:'book',tone:'purple'},
  'Compras':{icon:'bag',tone:'yellow'}, 'Tributos e taxas':{icon:'receipt',tone:'gray'}, 'Outras':{icon:'dots',tone:'gray'},
  'Transferências':{icon:'transfer',tone:'cyan'}, 'Receitas':{icon:'income',tone:'green'}, 'Salário':{icon:'coins',tone:'green'},
  'Trabalho':{icon:'briefcase',tone:'green'}, 'Investimentos':{icon:'trendUp',tone:'mint'}
};
function categoryVisual(name){
  // O catálogo do backend é a fonte da verdade de ícone e cor; o mapa local cobre a ausência dele.
  const catalog=state.financeCurrent?.catalog;
  const entry=catalog&&[...(catalog.expense||[]),...(catalog.income||[])].find(item=>item.name===name);
  if(entry&&financeIcons[entry.icon])return {icon:financeIcons[entry.icon],tone:TONES.has(entry.tone)?entry.tone:'gray'};
  if(categoryVisuals[name])return categoryVisuals[name];
  const folded=String(name||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  const match=Object.keys(categoryVisuals).find(key=>key.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()===folded);
  return match?categoryVisuals[match]:{icon:'dots',tone:'gray'};
}
const categoryTile = (name, options) => { const v=categoryVisual(name); return iconTile(v.icon,v.tone,options); };
// Card de métrica: ícone + rótulo, valor grande, detalhe e tendência opcional ({direction:'up'|'down'|'flat', label}).
function metricCard({icon:name='chart', tone='gray', label='', value='', detail='', trend=null, extra='', cls=''}={}){
  const trendMarkup=trendChip(trend);
  return `<article class="metric-card ${escapeHTML(cls)}"><div class="metric-card-top">${iconTile(name,tone,{size:'sm'})}<span>${escapeHTML(label)}</span></div><strong class="metric-card-value">${value}</strong>${detail||trendMarkup?`<div class="metric-card-detail">${trendMarkup} ${escapeHTML(detail)}</div>`:''}${extra}</article>`;
}
// Barra de progresso nativa com tom. value/max numéricos.
const meter = (value, max=100, {tone='accent', label='Progresso', compact=false}={}) =>
  `<progress class="meter ${toneClass(tone)}${compact?' compact':''}" value="${Math.max(0,Number(value)||0)}" max="${Math.max(1,Number(max)||1)}" aria-label="${escapeHTML(label)}"></progress>`;
// Anel de progresso em SVG (sem estilo inline, compatível com a CSP).
function ringMeter(percentValue, {tone='accent', size=44, stroke=5, label='', text=''}={}){
  const p=Math.max(0,Math.min(100,Number(percentValue)||0)),r=(size-stroke)/2,c=2*Math.PI*r;
  return `<span class="ring ${toneClass(tone)}" role="img" aria-label="${escapeHTML(label||`${Math.round(p)}%`)}"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle class="ring-track" cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke-width="${stroke}"/><circle class="ring-value" cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke-width="${stroke}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c*(1-p/100)).toFixed(2)}"/></svg>${text?`<span class="ring-label">${escapeHTML(text)}</span>`:''}</span>`;
}
// Colunas verticais. items: [{label, value, tone}]. format formata o valor no título acessível.
function barChart(items, {height=140, format=v=>String(v), label='Gráfico de barras'}={}){
  const list=items.filter(item=>Number.isFinite(Number(item.value)));
  if(!list.length)return '';
  const max=Math.max(...list.map(item=>Math.abs(Number(item.value))),1),col=36,gap=14,width=list.length*(col+gap)-gap,chartH=height-22;
  const bars=list.map((item,i)=>{const h=Math.max(2,Math.round(Math.abs(Number(item.value))/max*(chartH-6)));const x=i*(col+gap);
    return `<g class="${toneClass(item.tone||'accent')}"><title>${escapeHTML(item.label)}: ${escapeHTML(format(item.value))}</title><rect class="bar" x="${x}" y="${chartH-h}" width="${col}" height="${h}" rx="6"/><text x="${x+col/2}" y="${height-4}" text-anchor="middle">${escapeHTML(item.label)}</text></g>`;}).join('');
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHTML(label)}"><line class="gridline" x1="0" x2="${width}" y1="${chartH+.5}" y2="${chartH+.5}"/>${bars}</svg>`;
}
// Rosca com legenda. segments: [{label, value, tone}].
function donutChart(segments, {size=128, stroke=18, format=v=>String(v), label='Distribuição', center=''}={}){
  const list=segments.filter(s=>Number(s.value)>0);
  const total=list.reduce((sum,s)=>sum+Number(s.value),0);
  if(!total)return '';
  const r=(size-stroke)/2,c=2*Math.PI*r;let offset=0;
  const arcs=list.map(s=>{const len=Number(s.value)/total*c;const arc=`<g class="${toneClass(s.tone)}"><circle class="donut-arc" cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke-width="${stroke}" stroke-dasharray="${Math.max(0,len-1.5).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/></g>`;offset+=len;return arc;}).join('');
  const legend=list.map(s=>`<li class="${toneClass(s.tone)}"><span class="legend-dot"></span><span>${escapeHTML(s.label)}</span><span class="legend-value">${escapeHTML(format(s.value))}</span></li>`).join('');
  return `<div class="donut"><span class="ring" role="img" aria-label="${escapeHTML(label)}"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle class="donut-track" cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke-width="${stroke}"/>${arcs}</svg>${center?`<span class="ring-label">${escapeHTML(center)}</span>`:''}</span><ul class="donut-legend">${legend}</ul></div>`;
}
// Controle segmentado. options: [[valor, rótulo]]. Dispara data-action com data-value.
const segmented = (options, selected, action, label) =>
  `<div class="segmented" role="group" aria-label="${escapeHTML(label)}">${options.map(([value,text])=>`<button type="button" data-action="${escapeHTML(action)}" data-value="${escapeHTML(value)}" class="${value===selected?'selected':''}" aria-pressed="${value===selected}">${escapeHTML(text)}</button>`).join('')}</div>`;
// Selo de tendência. direction indica a seta; mood ('good'|'bad') a cor, para que um gasto maior apareça como alerta.
function trendChip(trend){
  if(!trend)return '';
  const direction=['up','down','flat'].includes(trend.direction)?trend.direction:'flat';
  const mood=trend.mood==='good'||trend.mood==='bad'?` is-${trend.mood}`:'';
  return `<span class="trend ${direction}${mood}">${icon(direction==='down'?'trendDown':direction==='up'?'trendUp':'arrow',13)}${escapeHTML(trend.label)}</span>`;
}
// Chaves de ícone devolvidas por /api/finance/overview → desenhos do conjunto do Kito.
const financeIcons = {food:'fork',entertainment:'tv',subscriptions:'cloud',home:'house',transport:'car',health:'heart',
  education:'book',shopping:'bag',taxes:'receipt',transfer:'transfer',other:'dots','income-salary':'coins',
  'income-freelance':'briefcase','income-refund':'refresh','income-investment':'trendUp','income-other':'income'};
// Bloco de ícone de uma categoria vinda do backend ({name, icon, tone}); recorre ao mapa local quando faltar algo.
function finTile(entry, options){
  const local=categoryVisual(entry?.name);
  return iconTile(financeIcons[entry?.icon]||local.icon, TONES.has(entry?.tone)?entry.tone:local.tone, options);
}
// Variação entre dois meses em linguagem simples. goodWhenUp define se subir é bom (entradas) ou ruim (gastos).
function monthTrend(changePercent, changeCents, {goodWhenUp=true, hasData=true}={}){
  if(!hasData || changeCents==null)return null;
  if(changeCents===0)return {direction:'flat',label:'igual ao mês anterior'};
  const up=changeCents>0;
  const amount=changePercent==null?displayMoney(Math.abs(changeCents)):`${Math.abs(changePercent).toLocaleString('pt-BR',{maximumFractionDigits:1})}%`;
  return {direction:up?'up':'down',mood:up===goodWhenUp?'good':'bad',label:`${up?'+':'−'}${hideBalances&&changePercent==null?'••':amount} vs. mês anterior`};
}
const monthShort = month => { const label=new Intl.DateTimeFormat('pt-BR',{month:'short'}).format(new Date(`${month}-01T12:00:00`)).replace('.',''); return label.charAt(0).toUpperCase()+label.slice(1); };
// Entradas x saídas por mês: duas colunas por grupo, verde e laranja.
function pairChart(history, {height=168, label='Entradas e saídas por mês'}={}){
  if(!history?.length)return '';
  const max=Math.max(1,...history.flatMap(m=>[m.incomeCents,m.expenseCents]));
  const col=16,inner=4,gap=26,group=col*2+inner,width=history.length*(group+gap)-gap,chartH=height-24;
  const bar=(x,value,cls,title)=>{const h=value?Math.max(3,Math.round(value/max*(chartH-8))):0;
    return `<rect class="bar ${cls}" x="${x}" y="${chartH-h}" width="${col}" height="${h}" rx="4"><title>${escapeHTML(title)}</title></rect>`;};
  const groups=history.map((m,i)=>{const x=i*(group+gap);
    return `<g>${bar(x,m.incomeCents,'bar-income',`${monthLabel(m.month)} · entrou ${money(m.incomeCents)}`)}${bar(x+col+inner,m.expenseCents,'bar-expense',`${monthLabel(m.month)} · saiu ${money(m.expenseCents)}`)}<text x="${x+group/2}" y="${height-6}" text-anchor="middle">${escapeHTML(monthShort(m.month))}</text></g>`;}).join('');
  return `<svg class="chart pair-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHTML(label)}"><line class="gridline" x1="0" x2="${width}" y1="${chartH+.5}" y2="${chartH+.5}"/>${groups}</svg>`;
}
// Ritmo do mês: gastos por dia em colunas (com escala) e o saldo acumulado como linha,
// em faixa própria acima das colunas, com o valor final rotulado.
function dailyChart(days, {height=160, label='Gastos por dia e saldo acumulado'}={}){
  if(!days?.length)return '';
  const col=10,gap=4,left=0,plotW=days.length*(col+gap)-gap,labelW=74,width=plotW+labelW,base=height-20;
  const lineTop=10,lineBottom=Math.round(height*.38),barTop=lineBottom+14;
  const maxSpend=Math.max(1,...days.map(d=>d.expenseCents));
  const past=days.filter(d=>!d.future);
  const balances=past.map(d=>d.balanceCents);
  const lo=Math.min(0,...balances),hi=Math.max(0,...balances),span=Math.max(1,hi-lo);
  const y=v=>lineBottom-((v-lo)/span)*(lineBottom-lineTop);
  const bars=days.map((d,i)=>{const h=d.expenseCents?Math.max(2,Math.round(d.expenseCents/maxSpend*(base-barTop))):0;
    return `<rect class="bar bar-expense${d.future?' is-future':''}" x="${left+i*(col+gap)}" y="${base-h}" width="${col}" height="${h}" rx="2.5"><title>${escapeHTML(fmtDate(d.date))}: saiu ${escapeHTML(money(d.expenseCents))}${d.incomeCents?`, entrou ${escapeHTML(money(d.incomeCents))}`:''}</title></rect>`;}).join('');
  const px=i=>(left+i*(col+gap)+col/2);
  const points=past.map((d,i)=>`${px(i).toFixed(1)},${y(d.balanceCents).toFixed(1)}`).join(' ');
  const last=past.at(-1);
  const lastLabel=last?`<circle class="balance-dot" cx="${px(past.length-1).toFixed(1)}" cy="${y(last.balanceCents).toFixed(1)}" r="3"/><text class="chart-value" x="${(plotW+6).toFixed(1)}" y="${(y(last.balanceCents)+4).toFixed(1)}">${escapeHTML(hideBalances?'••••':compactMoney(last.balanceCents))}</text>`:'';
  const zero=lo<0&&hi>0?`<line class="gridline is-zero" x1="0" x2="${plotW}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>`:'';
  const ticks=[0,9,19,days.length-1].filter((v,i,a)=>v<days.length&&a.indexOf(v)===i)
    .map(i=>`<text x="${i===0?0:px(i)}" y="${height-5}" text-anchor="${i===0?'start':'middle'}">${Number(days[i].date.slice(8))}</text>`).join('');
  const scale=`<line class="gridline" x1="0" x2="${plotW}" y1="${barTop}" y2="${barTop}"/><text class="chart-axis" x="${(plotW+6).toFixed(1)}" y="${barTop+4}">${escapeHTML(hideBalances?'••••':compactMoney(maxSpend))}/dia</text><line class="gridline" x1="0" x2="${plotW}" y1="${base+.5}" y2="${base+.5}"/>`;
  return `<svg class="chart daily-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHTML(label)}">${scale}${zero}${bars}${points?`<polyline class="balance-line" points="${points}" fill="none"/>`:''}${lastLabel}${ticks}</svg>`;
}
// Chips de filtro (mesma assinatura do controle segmentado).
const chips = (options, selected, action, label) =>
  `<div class="chip-row" role="group" aria-label="${escapeHTML(label)}">${options.map(([value,text])=>`<button type="button" class="chip" data-action="${escapeHTML(action)}" data-value="${escapeHTML(value)}" aria-pressed="${value===selected}">${escapeHTML(text)}</button>`).join('')}</div>`;

async function api(path, data) {
  const options = data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','x-csrf-token':csrf},body:JSON.stringify(data)};
  const response=await fetch(path,{...options,credentials:'same-origin',cache:'no-store'});
  const result=await response.json();
  if(!response.ok) throw Error(result.error||`Falha HTTP ${response.status}`);
  return result;
}
let loadRequestId = 0;
let lastLoadedAt = 0;
let pendingRefreshRender = false;
async function load({silent=false,forceRender=false}={}) {
  const requestId=++loadRequestId;
  const day=localDay();
  const currentMonth=day.slice(0,7);
  const selectedMonth=state.financeMonth||currentMonth;
  const requests={hub:`/api/hub?day=${day}`,jobs:'/api/opportunities',...(silent?{}:{pc:'/api/pc'}),activity:'/api/activity',
    bank:`/api/banking?month=${currentMonth}`,finance:`/api/finance/overview?month=${currentMonth}`,
    previous:`/api/finance/overview?month=${shiftMonth(currentMonth,-1)}`,
    next:`/api/finance/overview?month=${shiftMonth(currentMonth,1)}`,
    ...(selectedMonth!==currentMonth?{financeSelected:`/api/finance/overview?month=${selectedMonth}`}:{})};
  requests.assistant='/api/finance/assistant';
  if(!silent)requests.sync='/api/sync';
  const keys=Object.keys(requests);
  const settled=await Promise.allSettled(keys.map(key=>api(requests[key])));
  if(requestId!==loadRequestId)return false;
  const results=settled;
  const result=Object.fromEntries(keys.map((key,i)=>[key,settled[i]]));
  const {hub:hubResult,jobs:jobsResult,pc:pcResult,activity:activityResult,bank:bankResult,finance:financeResult,financeSelected,previous:previousResult,next:nextResult}=result;
  const before=silent?JSON.stringify([state.hub,state.jobs,state.counts,state.activity,state.banking,state.bankLoadError,state.financeCurrent,state.financeOverview,state.financePrevious,state.financeNext]):null;
  if(hubResult.status==='fulfilled')state.hub=hubResult.value;
  if(jobsResult.status==='fulfilled'){state.jobs=jobsResult.value.items;state.funnel=jobsResult.value.funnel||null;state.counts=Object.fromEntries(jobsResult.value.stats.map(s=>[s.status,s.count]));state.resumeFolder=jobsResult.value.resume_folder||'';}
  if(pcResult?.status==='fulfilled')state.pc=pcResult.value;
  if(activityResult.status==='fulfilled')state.activity=activityResult.value;
  if(bankResult.status==='fulfilled')state.banking=bankResult.value;
  state.bankLoadError=bankResult.status==='rejected';
  if(result.assistant.status==='fulfilled')state.assistant.configured=result.assistant.value.configured;
  if(result.sync?.status==='fulfilled')state.sync=result.sync.value;
  if(previousResult.status==='fulfilled')state.financePrevious=previousResult.value;
  if(nextResult.status==='fulfilled')state.financeNext=nextResult.value;
  if(financeResult.status==='fulfilled'){state.financeCurrent=financeResult.value;state.financeError='';}
  else state.financeError=financeResult.reason?.message||'Não foi possível calcular o resumo financeiro.';
  if(financeSelected?.status==='fulfilled')state.financeOverview=financeSelected.value;
  else if(selectedMonth===currentMonth&&financeResult.status==='fulfilled')state.financeOverview=financeResult.value;
  const errors=results.filter(r=>r.status==='rejected');
  if(errors.length && !silent)toast(errors[0].reason.message,'error');
  if(hubResult.status==='rejected' && jobsResult.status==='rejected'){
    if(silent)return false;
    throw Error('Não foi possível carregar os dados locais.');
  }
  // Nome da entrevista inicial na barra lateral e no avatar do topo.
  const profileName=state.hub?.profile?.name||'';
  const initial=(profileName.trim()[0]||'K').toLocaleUpperCase('pt-BR');
  for(const el of $$('.user-avatar, .topbar-avatar'))el.textContent=initial;
  const userName=$('.user-text strong');if(userName)userName.textContent=profileName.split(/\s+/)[0]||'Meu Kito';
  const pending=state.counts.pending_review||0;
  const navPending=$('#nav-pending');
  navPending.textContent=pending;
  navPending.hidden=pending===0;
  updateNotificationBadge();
  lastLoadedAt=Date.now();
  const bankStatus=state.bankLoadError?' · Bancos indisponíveis':state.bankSyncError&&connectedBanks()?' · Falha na sincronização bancária':'';
  $('#footer-sync').textContent=`${errors.length?'Leitura parcial':'Atualizado'} às ${new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}${bankStatus}`;
  if(!silent || forceRender || before!==JSON.stringify([state.hub,state.jobs,state.counts,state.activity,state.banking,state.bankLoadError,state.financeCurrent,state.financeOverview,state.financePrevious,state.financeNext])){
    if(silent && editingInProgress()){
      pendingRefreshRender=true;
      return errors.length===0;
    }
    pendingRefreshRender=false;
    const focused=document.activeElement;
    const focusedId=focused?.closest('#main-content')?focused.id:null;
    const selection=focusedId&&['text','search','email','url','tel','password'].includes(focused.type)?
      {start:focused.selectionStart,end:focused.selectionEnd}:null;
    render();
    if(focusedId){
      const replacement=document.getElementById(focusedId);
       if(replacement){replacement.focus({preventScroll:true});if(selection)replacement.setSelectionRange(selection.start,selection.end);}
    }
  }
  return errors.length===0;
}
const mobileQuery=window.matchMedia('(max-width:740px)');
const mobileMenu=$('#mobile-menu');
const mobileShade=$('#mobile-shade');
const sidebar=$('#sidebar-navigation');
function setMobileMenu(open,{restoreFocus=false}={}){
  const expanded=Boolean(open&&mobileQuery.matches);
  document.body.classList.toggle('sidebar-open',expanded);
  mobileMenu.setAttribute('aria-expanded',String(expanded));
  mobileMenu.setAttribute('aria-label',expanded?'Fechar menu':'Abrir menu');
  mobileShade.hidden=!expanded;
  sidebar.inert=mobileQuery.matches&&!expanded;
  if(expanded){
    (sidebar.querySelector('.nav-link.active')||sidebar.querySelector('a[href]'))?.focus({preventScroll:true});
  }else if(restoreFocus){
    mobileMenu.focus({preventScroll:true});
  }
}
function navigate(view,updateHash=true,focusContent=false){
  if(!labels[view] && !state.hub?.spaces?.some(s=>`space-${s.id}`===view))view='overview';
  if(state.hub && state.hub.modules[view]===false)view='overview';
  state.view=view;
  if(updateHash && location.hash!==`#${view}`)history.replaceState(null,'',`#${view}`);
  setMobileMenu(false);
  render();
  if(focusContent)main.focus({preventScroll:true});
  if(view==='correio')refreshMail({inbox:true}).catch(error=>{state.mailError=error.message;renderMailIfVisible();});
}
const commandBackdrop=$('#command-backdrop');
const commandSearch=$('#command-search');
const commandInput=$('#command-input');
const commandResults=$('#command-results');
let focusBeforeCommand=null;
const commandIcons={overview:'overview',health:'heart',vagas:'briefcase',correio:'inbox',tasks:'check',routine:'repeat',calendar:'calendar',finance:'wallet',pc:'monitor',shortcuts:'link',spaces:'overview',settings:'settings'};
function commandItems(){
  const actions=[
    {action:'event',label:'Novo compromisso',kind:'Ação rápida',icon:'calendar',module:'calendar'},
    {action:'task',label:'Nova tarefa',kind:'Ação rápida',icon:'check',module:'tasks'},
    {action:'routine',label:'Nova atividade na rotina',kind:'Ação rápida',icon:'calendar',module:'routine'},
    {action:'finance',label:'Novo lançamento',kind:'Ação rápida',icon:'wallet',module:'finance'},
    {action:'job',label:'Adicionar vaga',kind:'Ação rápida',icon:'briefcase',module:'vagas'},
    {view:'vagas',label:'Buscar vagas',kind:'Acesso rápido',icon:'search',module:'vagas'}
  ].filter(item=>state.hub.modules[item.module]!==false);
  const modules=Object.entries(labels)
    .filter(([view])=>state.hub.modules[view]!==false)
    .map(([view,label])=>({view,label,kind:'Módulo',icon:commandIcons[view]}));
  const spaces=state.hub.spaces.map(space=>({view:`space-${space.id}`,label:space.title,kind:'Espaço',icon:'overview'}));
  return [...actions,...modules,...spaces];
}
function renderCommandResults(){
  const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
  const query=normalize(commandInput.value.trim());
  const matches=commandItems().filter(item=>normalize(item.label).includes(query));
  commandResults.innerHTML=matches.length?(query?'':'<p class="command-group-title">Ações e páginas</p>')+matches.map(item=>`<button type="button" class="command-option" ${item.action?`data-command-action="${item.action}"`:`data-command-view="${escapeHTML(item.view)}"`}><span class="command-icon">${icon(item.icon,17)}</span><span class="command-title">${text(item.label)}</span><span class="command-kind">${item.kind}</span></button>`).join(''):'<p class="command-empty">Nenhum resultado encontrado.</p>';
}
function openCommand(){
  if(!state.hub||!dialogBackdrop.hidden)return;
  if(!commandBackdrop.hidden){commandInput.focus();commandInput.select();return;}
  focusBeforeCommand=document.activeElement;
  setMobileMenu(false);
  commandInput.value='';
  renderCommandResults();
  commandBackdrop.hidden=false;
  commandSearch.setAttribute('aria-expanded','true');
  commandInput.focus();
}
function closeCommand(restoreFocus=true){
  if(commandBackdrop.hidden)return;
  commandBackdrop.hidden=true;
  commandSearch.setAttribute('aria-expanded','false');
  if(restoreFocus)(focusBeforeCommand?.isConnected?focusBeforeCommand:commandSearch).focus({preventScroll:true});
  focusBeforeCommand=null;
}
commandSearch.addEventListener('click',openCommand);
commandInput.addEventListener('input',renderCommandResults);
commandResults.addEventListener('click',event=>{
  const choice=event.target.closest('[data-command-view], [data-command-action]');
  if(!choice)return;
  if(choice.dataset.commandAction){
    closeCommand();
    addDialog(choice.dataset.commandAction);
    return;
  }
  closeCommand(false);
  navigate(choice.dataset.commandView,true,true);
});
commandBackdrop.addEventListener('click',event=>{if(event.target===commandBackdrop)closeCommand();});
document.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='k'){
    if(!dialogBackdrop.hidden)return;
    event.preventDefault();
    openCommand();
    return;
  }
  if(commandBackdrop.hidden)return;
  if(event.key==='Escape'){
    event.preventDefault();
    closeCommand();
    return;
  }
  const options=$$('.command-option',commandResults);
  const index=options.indexOf(document.activeElement);
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();
    if(!options.length)return;
    const next=event.key==='ArrowDown'?(index+1)%options.length:(index<0?options.length-1:index-1);
    (options[next]||commandInput).focus();
  }else if(event.key==='Enter'&&document.activeElement===commandInput&&options.length){
    event.preventDefault();
    options[0].click();
  }else if(event.key==='Tab'){
    const first=commandInput,last=options.at(-1)||commandInput;
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
});
let lastRenderedView=null;
let viewEnterTimer=0;
function spaceForView(){return state.hub?.spaces?.find(s=>`space-${s.id}`===state.view);}
// Menu em dois níveis: o trilho lateral mostra as áreas e as abas do topo mostram as páginas de cada uma.
// As rotas (#vagas, #tasks…) continuam as mesmas, então atalhos, busca e avisos não mudam.
const navGroups = {hoje:['overview'],saude:['health'],trabalho:['vagas','correio'],organizar:['calendar','tasks','routine','spaces'],dinheiro:['finance'],mais:['pc','shortcuts','settings']};
const navGroupOf = view => view.startsWith('space-')?'organizar':Object.keys(navGroups).find(key=>navGroups[key].includes(view))||'hoje';
function renderNav(label){
  const current=navGroupOf(state.view);
  const enabled=view=>state.hub?.modules?.[view]!==false;
  for(const link of $$('.nav-link[data-group]')){
    const views=navGroups[link.dataset.group].filter(enabled);
    link.hidden=!views.length;
    if(views.length){link.dataset.view=views[0];link.setAttribute('href',`#${views[0]}`);}
    const active=link.dataset.group===current;
    link.classList.toggle('active',active);
    if(active)link.setAttribute('aria-current',views.length>1?'true':'page');else link.removeAttribute('aria-current');
  }
  const counts={vagas:state.counts.pending_review||0,correio:Number(state.mailStatus?.unread||0)};
  const pages=navGroups[current].filter(enabled).map(view=>({view,label:labels[view],count:counts[view]||0}));
  if(current==='organizar')pages.push(...(state.hub?.spaces||[]).map(s=>({view:`space-${s.id}`,label:s.title,count:0})));
  const nav=$('#section-nav');
  const tabs=pages.length>1;
  const focused=nav.contains(document.activeElement)?document.activeElement.dataset.view:null;
  const markup=tabs?pages.map(p=>`<a href="#${p.view}" data-view="${p.view}" class="section-tab${p.view===state.view?' active':''}" ${p.view===state.view?'aria-current="page"':''} title="${escapeHTML(p.label)}">${escapeHTML(p.label)}${p.count?`<span class="section-count">${p.count}</span>`:''}</a>`).join(''):'';
  if(nav.innerHTML!==markup){
    nav.innerHTML=markup;
    if(focused)nav.querySelector(`[data-view="${focused}"]`)?.focus({preventScroll:true});
    nav.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  nav.hidden=!tabs;
  $('#breadcrumb').textContent=label;
  $('#breadcrumb').classList.toggle('visually-hidden',tabs);
}
function render(){
  if(!state.hub)return;
  $$('[data-module]').forEach(el=>el.hidden=state.hub.modules[el.dataset.module]===false);
  const hour=new Date().getHours();
  $('#topbar-date').textContent=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
  const views={overview:overviewView,health:healthView,vagas:jobsView,correio:mailView,tasks:tasksView,routine:routineView,calendar:calendarView,finance:financeView,pc:pcView,shortcuts:shortcutsView,spaces:spacesView,settings:settingsView};
  const chosen=spaceForView();
  if(!views[state.view]&&!chosen)state.view='overview';
  const label=chosen?.title||labels[state.view];
  $('#breadcrumb').textContent=label;
  document.title=`${label} · Kito`;
  renderNav(label);
  const entering=lastRenderedView!==state.view;
  main.dataset.view=chosen?'space':state.view;
  main.innerHTML=chosen?spaceView(chosen):views[state.view]();
  if(state.view==='finance')mountAssistantActor();
  if(state.view==='health'){const m=healthMeasures();window.kitoMascot?.mount($('.mascot-holder',main),m.height,m.weight);}
  // Larguras proporcionais via propriedade CSS (a CSP não permite style="" no HTML gerado).
  main.querySelectorAll('.skel[data-w]').forEach(el=>{el.style.width=`${Number(el.dataset.w)||50}%`;el.style.height=`${Number(el.dataset.h)||14}px`;});
  main.querySelectorAll('[data-flow]').forEach(el=>el.style.setProperty('--flow',`${Math.max(0,Math.min(100,Number(el.dataset.flow)||0))}%`));
  // Entrada curta só quando a página muda; atualizações silenciosas não animam.
  if(lastRenderedView!==state.view){
    main.classList.remove('view-enter');
    if(lastRenderedView!==null){void main.offsetWidth;main.classList.add('view-enter');clearTimeout(viewEnterTimer);viewEnterTimer=setTimeout(()=>main.classList.remove('view-enter'),420);}
    lastRenderedView=state.view;
  }
  if(state.updates?.updateAvailable){
    main.insertAdjacentHTML('afterbegin',`<aside class="update-banner" role="status"><div><strong>Nova versão do Kito disponível · ${escapeHTML(state.updates.latestVersion)}</strong><span>Você está usando a versão ${escapeHTML(state.updates.currentVersion)}. Baixe a mais recente para continuar atualizado.</span></div><button type="button" class="button primary" data-action="download-update">${icon('download',17)} Atualizar</button></aside>`);
  }
  main.dataset.view=state.view;
  if(state.view==='overview')decorateHoje(entering);
  window.kitoMotion?.afterRender(main,{view:state.view,entering});
}
function pageHeading(title,subtitle,action='') {return `<section class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</section>`;}
function sectionLink(view,label='Ver tudo'){return `<a class="section-link" href="#${view}" data-view="${view}">${label} ${icon('arrow',15)}</a>`;}
const isInternship = j => /estagi(?:o|ari[oa])|\bintern(?:ship)?\b/i.test(`${j.title||''} ${j.contract_type||''}`.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
// Destaques que a triagem salvou em match_reason ("Cargo cita motion · Trabalho remoto. Confira...").
function jobHighlights(j){
  // Vagas novas trazem os destaques em campo próprio; as antigas usam o texto de match_reason.
  if(j.match_highlights?.highlights?.length)return j.match_highlights.highlights.filter(item=>item.length<=60).slice(0,6);
  const raw=String(j.match_reason||'').replace(/\.?\s*Confira os requisitos.*$/i,'').trim();
  if(!raw.includes(' · '))return [];
  return raw.split(' · ').map(item=>item.trim()).filter(item=>item&&item.length<=60).slice(0,6);
}
const scoreTone = score => score>=80?'green':score>=60?'blue':'gray';
// Inicial da empresa num bloco colorido; o tom sai de um hash do nome, então é estável entre telas.
const COMPANY_TONES=['blue','indigo','purple','pink','red','orange','yellow','green','mint','teal','cyan','brown'];
function companyTile(name,{size=''}={}){
  const label=String(name||'?').trim()||'?';
  let hash=0;for(const ch of label.toLocaleLowerCase('pt-BR'))hash=(hash*31+ch.codePointAt(0))>>>0;
  return `<span class="icon-tile company-tile ${toneClass(COMPANY_TONES[hash%COMPANY_TONES.length])}${size?` ${size}`:''}" aria-hidden="true">${escapeHTML(label.slice(0,1).toLocaleUpperCase('pt-BR'))}</span>`;
}
// Algumas fontes listam dezenas de países; na lista basta saber se o Brasil está entre eles.
function shortPlace(value){
  const full=String(value||''),parts=full.split(',').map(part=>part.trim());
  if(parts.length<=3)return full;
  const cut=parts[0].lastIndexOf('·'),prefix=cut<0?'':`${parts[0].slice(0,cut+1)} `;
  return `${prefix}${/\bbra[sz]il\b/i.test(full)?'Brasil':parts[0].slice(cut+1).trim()} e outros países`;
}
function jobRow(j,compact=false){
  const score=Number.isInteger(j.match_score)?j.match_score:null;
  const highlights=compact?[]:jobHighlights(j).slice(0,3);
  const place=shortPlace(j.location)||j.contract_type;
  const meta=`${text(j.company)}${place?`<span class="middle-dot">·</span>${escapeHTML(place)}`:''}${!compact&&j.source?`<span class="middle-dot">·</span>${escapeHTML(j.source)}`:''}${compact&&score!==null?`<span class="job-match"><span class="middle-dot">·</span>${score}/100 aderência</span>`:''}`;
  const chipsMarkup=highlights.length?`<span class="job-highlights">${highlights.map(h=>`<span class="job-highlight">${escapeHTML(h)}</span>`).join('')}</span>`:'';
  const scoreMarkup=!compact&&score!==null?`<span class="job-score ${toneClass(scoreTone(score))}" title="Aderência estimada">${ringMeter(score,{tone:scoreTone(score),size:28,stroke:3.5,label:`${score} de 100`})}<span>${score}/100 aderência</span></span>`:'';
  return `<button class="job-row ${compact?'job-compact':''}" data-action="job-detail" data-id="${j.id}">${companyTile(j.company)}<span class="job-name"><strong>${text(j.title)}${!compact&&isNewJob(j)?'<em class="job-new">Nova</em>':''}</strong><small>${meta}</small>${chipsMarkup}${compact?'':`<small class="job-added">Adicionada em ${fmtJobAdded(j.created_at)}</small>`}</span>${scoreMarkup}${!compact&&j.status==='pending_review'?'<span></span>':statusBadge(j.status,j.stage)}<span class="job-arrow">${icon('chevron',17)}</span></button>`;
}
function taskRow(t,compact=false){const overdue=!t.done&&t.due_date&&t.due_date.slice(0,10)<localDay();return `<div class="task-row ${t.done?'completed':''} ${overdue?'task-overdue':''}"><label class="task-label"><input class="custom-check" type="checkbox" data-action="toggle-task" data-id="${t.id}" ${t.done?'checked':''}><span class="task-line"><strong>${text(t.title)}</strong><small>${overdue?'Atrasada · ':''}${t.due_date?fmtDate(t.due_date):'Sem prazo'}${t.priority==='high'?' · Prioridade alta':''}</small></span></label>${compact?'':`<button data-action="delete-task" data-id="${t.id}" class="quiet-icon" aria-label="Excluir tarefa ${escapeHTML(t.title)}" title="Excluir tarefa">${icon('trash',16)}</button>`}</div>`;}
function routineRow(r,compact=false){return `<div class="task-row ${r.done?'completed':''}"><label class="task-label"><input class="custom-check" type="checkbox" data-action="toggle-routine" data-id="${r.id}" ${r.done?'checked':''}><span class="task-line"><strong>${text(r.title)}</strong><small>${r.time||'Sem horário'}</small></span></label>${compact?'':`<button data-action="delete-routine" data-id="${r.id}" class="quiet-icon" aria-label="Excluir ${escapeHTML(r.title)}" title="Excluir atividade">${icon('trash',16)}</button>`}</div>`;}
function overviewFinance(){
  const manual=state.hub.finance;
  const items=state.banking?.items||[];
  const hasImportedBank=items.some(item=>item.last_synced_at);
  const ov=state.financeCurrent;
  if(ov?.totals){
    // Visão unificada: lançamentos manuais e bancos, já sem transferências internas.
    const bank=ov.sources?.bank||{};
    const dates=items.map(item=>Date.parse(item.last_synced_at)).filter(Number.isFinite);
    const source=state.bankLoadError?'Bancos · consulta indisponível':state.bankSyncError?'Bancos · atualização falhou':
      items.length&&(bank.stale||items.some(item=>item.last_error||!item.last_synced_at))?'Bancos e seus lançamentos · conexão pendente':
      hasImportedBank&&dates.length?`Bancos e seus lançamentos · consultados em ${fmtTime(new Date(Math.min(...dates)).toISOString())}`:'Seus lançamentos';
    return {balance:ov.totals.netCents,income:ov.totals.incomeCents,expense:ov.totals.expenseCents,
      top:ov.categories?.[0]||null,trend:ov.comparison,source,bank:hasImportedBank};
  }
  if(!hasImportedBank || !state.banking?.insights){
    return {balance:manual.balance,income:manual.income,expense:manual.expense,
      source:items.length?'Seus lançamentos · bancos aguardando sincronização':'Seus lançamentos',bank:false};
  }
  const insights=state.banking.insights;
  const dates=items.map(item=>Date.parse(item.last_synced_at)).filter(Number.isFinite);
  const oldest=dates.length?Math.min(...dates):null;
  const warning=state.bankLoadError||state.bankSyncError||items.some(item=>item.last_error||!item.last_synced_at);
  const source=state.bankLoadError?'Bancos · consulta indisponível':state.bankSyncError?'Bancos · atualização falhou':warning?'Bancos · conexão pendente':
    `Bancos · consultados pelo Kito em ${fmtTime(new Date(oldest).toISOString())}`;
  return {balance:insights.netCents,income:insights.incomeCents,expense:insights.expenseCents,source,bank:true};
}
// ── Saúde ──
// Rascunho das medidas enquanto o usuário mexe nos controles; some depois de salvar.
let healthDraft=null;
const HEALTH_LIMITS={height:{min:130,max:220,step:1,unit:'cm',label:'Altura'},weight:{min:35,max:200,step:.5,unit:'kg',label:'Peso'}};
const decimal=value=>String(value).replace('.',',');
const shortDay=day=>`${day.slice(8)}/${day.slice(5,7)}`;
function healthMeasures(){
  const h=state.hub.health;
  return healthDraft||{height:h.height_cm||175,weight:h.weights.length?h.weights.at(-1).grams/1000:75};
}
const bodyIndex=({height,weight})=>decimal((weight/(height/100)**2).toFixed(1));
function sleepHours({bed,wake}){
  const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
  const total=(minutes(wake)-minutes(bed)+1440)%1440;
  return `${Math.floor(total/60)} h ${String(total%60).padStart(2,'0')}`;
}
function healthSlider(key,value,known){
  const l=HEALTH_LIMITS[key];
  return `<div class="health-measure">
    <div class="health-measure-head"><label for="health-${key}">${l.label}</label><output><span data-health-value="${key}">${known?decimal(value):'—'}</span> <small>${l.unit}</small></output></div>
    <div class="health-stepper">
      <button type="button" data-action="health-step" data-key="${key}" data-step="${-l.step}" aria-label="Diminuir ${l.label.toLowerCase()}">−</button>
      <input id="health-${key}" type="range" data-health="${key}" min="${l.min}" max="${l.max}" step="${l.step}" value="${value}">
      <button type="button" data-action="health-step" data-key="${key}" data-step="${l.step}" aria-label="Aumentar ${l.label.toLowerCase()}">+</button>
    </div></div>`;
}
function weightChart(weights){
  if(weights.length<2)return `<p class="health-empty">${weights.length?'Salve o peso em outro dia para ver a evolução.':'Salve suas medidas para começar o histórico de peso.'}</p>`;
  const kilos=weights.map(w=>w.grams/1000),low=Math.floor(Math.min(...kilos))-1,high=Math.ceil(Math.max(...kilos))+1;
  const times=weights.map(w=>Date.parse(w.day)),span=times.at(-1)-times[0]||1;
  const x=i=>34+(times[i]-times[0])/span*292,y=kg=>12+(high-kg)/(high-low)*64;
  const grid=[high,(high+low)/2,low].map(kg=>`<path class="health-grid-line" d="M30 ${y(kg)}H330"/><text x="0" y="${y(kg)+4}">${decimal(Math.round(kg*10)/10)}</text>`).join('');
  return `<svg class="health-chart" viewBox="0 0 336 88" role="img" aria-label="Peso de ${decimal(kilos[0])} para ${decimal(kilos.at(-1))} quilos">${grid}
    <path class="health-line" d="${kilos.map((kg,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${y(kg).toFixed(1)}`).join('')}"/>
    <circle cx="${x(kilos.length-1)}" cy="${y(kilos.at(-1))}" r="4"/></svg>
    <div class="health-range"><span>${shortDay(weights[0].day)}</span><span>${shortDay(weights.at(-1).day)}</span></div>`;
}
// Horas dormidas nas últimas sete noites; dias sem registro ficam em branco.
function sleepChart(nights){
  const hours=n=>{const minutes=v=>Number(v.slice(0,2))*60+Number(v.slice(3));return ((minutes(n.wake)-minutes(n.bed)+1440)%1440)/60;};
  const top=Math.max(10,...nights.map(hours));
  const bars=Array.from({length:7},(_,i)=>{
    const date=new Date();date.setDate(date.getDate()-(6-i));
    const night=nights.find(n=>n.day===localDayOf(date)),x=i*48+12,height=night?hours(night)/top*70:0;
    return `<rect class="sleep-slot" x="${x}" y="16" width="24" height="70" rx="6"/>${night?`<rect class="sleep-bar" x="${x}" y="${86-height}" width="24" height="${height}" rx="6"/><text x="${x+12}" y="11">${decimal(Math.round(hours(night)*10)/10)}</text>`:''}<text x="${x+12}" y="101">${new Intl.DateTimeFormat('pt-BR',{weekday:'short'}).format(date).replace('.','')}</text>`;
  }).join('');
  return `<svg class="sleep-chart" viewBox="0 0 336 106" role="img" aria-label="Sono nas últimas sete noites: ${nights.length} registradas">${bars}</svg>`;
}
function healthView(){
  const h=state.hub.health,m=healthMeasures(),meal=h.meals.at(-1);
  const unsaved=!!healthDraft;
  return `<div class="saude">
    <section class="panel saude-stage"><h1>Seu Kito</h1>
      <div class="mascot-holder"><img src="/kito-mark.png" alt="Kito"></div>
      <p>Arraste para girar. Clique no Kito para ele pular.</p></section>
    <div class="saude-side">
      <section class="panel health-card"><h2>Suas medidas</h2>
        ${h.height_cm?'':'<p class="health-empty">Ajuste para as suas medidas e salve.</p>'}
        ${healthSlider('height',m.height,h.height_cm||healthDraft)}${healthSlider('weight',m.weight,h.weights.length||healthDraft)}
        <div class="health-index"><span>Índice de massa corporal</span><strong data-health-value="index">${h.height_cm||healthDraft?bodyIndex(m):'—'}</strong></div>
        <button type="button" class="button primary" data-action="save-health" ${unsaved?'':'disabled'}>${icon('check',16)}<span>Salvar medidas</span></button></section>
      <div class="health-tiles">
        <section class="panel"><h2>Refeição</h2><strong>${meal?meal.time:'—'}</strong><span>${meal?text(meal.title):'Nada hoje'}</span></section>
        <section class="panel"><h2>Sono</h2><strong>${h.sleep?sleepHours(h.sleep):'—'}</strong><span>${h.sleep?(h.sleep.day===localDay()?`dormiu às ${h.sleep.bed}`:`em ${shortDay(h.sleep.day)}`):'Sem registro'}</span></section>
      </div>
      <div class="health-actions">${button('Registrar refeição','add-health-meal')}${button('Registrar sono','add-health-sleep','moon','button outline')}</div>
      </div><div class="saude-side">
      <section class="panel health-card"><h2>Peso</h2>${weightChart(h.weights)}</section>
      <section class="panel health-card"><h2>Sono nas últimas 7 noites</h2>${sleepChart(h.nights)}</section>
      <section class="panel health-card"><h2>Refeições de hoje</h2>${h.meals.length?`<ul class="health-meals">${h.meals.map(r=>`<li><time>${r.time}</time><span>${text(r.title)}</span><button type="button" class="icon-button" data-action="remove-health-meal" data-id="${r.id}" aria-label="Remover ${escapeHTML(r.title)}">${icon('trash',15)}</button></li>`).join('')}</ul>`:'<p class="health-empty">Registre o que comeu e o horário aparece aqui.</p>'}</section>
    </div></div>`;
}
// Atualiza o bonequinho e os números sem redesenhar a tela, para o controle não perder o foco.
function setHealthMeasure(key,value){
  const l=HEALTH_LIMITS[key],next={...healthMeasures(),[key]:Math.max(l.min,Math.min(l.max,value))};
  healthDraft=next;
  $(`#health-${key}`).value=next[key];
  for(const name in HEALTH_LIMITS)$(`[data-health-value="${name}"]`).textContent=decimal(next[name]);
  $('[data-health-value="index"]').textContent=bodyIndex(next);
  $('[data-action="save-health"]').disabled=false;
  window.kitoMascot?.set(next.height,next.weight);
}

// ── Tela Hoje ──
const monthName = month => new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(`${month}-01T12:00:00`));
// Dias entre hoje e a data (negativo = já passou).
const daysUntil = day => Math.round((Date.parse(`${day.slice(0,10)}T12:00:00`)-Date.parse(`${localDay()}T12:00:00`))/86400000);
const dueText = day => {const n=daysUntil(day);return n<0?'atrasada':n===0?'vence hoje':n===1?'vence amanhã':`${day.slice(8,10)}/${day.slice(5,7)}`;};
// Contas do mês, mais as avulsas do mês passado ainda em aberto e as do mês que vem já perto de vencer.
const openBills = () => state.hub.modules.finance===false?[]:[
  ...(state.financePrevious?.bills?.bills||[]).filter(b=>!b.repeat_monthly),
  ...(state.financeCurrent?.bills?.bills||[]),
  ...(state.financeNext?.bills?.bills||[]).filter(b=>daysUntil(b.due_on)<=7)
].filter(b=>!b.paid).sort((a,b)=>a.due_on.localeCompare(b.due_on));
function hojeSummary(){
  const parts=[];
  const urgent=openBills().filter(b=>daysUntil(b.due_on)<=1);
  if(urgent.length===1)parts.push(`${escapeHTML(urgent[0].description)} ${daysUntil(urgent[0].due_on)<0?'está atrasada':dueText(urgent[0].due_on)}`);
  else if(urgent.length)parts.push(`${urgent.length} contas pedem atenção`);
  const overdue=state.hub.modules.tasks===false?0:state.hub.tasks.filter(t=>!t.done&&t.due_date&&daysUntil(t.due_date)<0).length;
  if(overdue)parts.push(plural(overdue,'tarefa atrasada','tarefas atrasadas'));
  const pending=state.counts.pending_review||0;
  if(pending)parts.push(plural(pending,'vaga para revisar','vagas para revisar'));
  if(!parts.length)return 'Nada urgente por aqui.';
  const joined=parts.length>1?`${parts.slice(0,-1).join(', ')} e ${parts.at(-1)}`:parts[0];
  return `${joined.charAt(0).toLocaleUpperCase('pt-BR')}${joined.slice(1)}.`;
}
// Gasto acumulado dia a dia do mês atual e do anterior, mais a previsão pelo ritmo médio.
function spendSeries(){
  const now=state.financeCurrent,before=state.financePrevious;
  if(!now?.daily?.length)return null;
  let total=0;
  const current=now.daily.filter(d=>!d.future).map(d=>(total+=d.expenseCents));
  let past=0;
  const previous=(before?.month===shiftMonth(now.month,-1)?before.daily:[]).map(d=>(past+=d.expenseCents));
  const days=now.daily.length;
  const average=current.length?total/current.length:0;
  // Previsão: com o mês anterior, soma o que ainda se gastou dali até o fim (contas do começo do mês não inflam);
  // sem ele, usa o ritmo médio.
  const rest=past>0&&current.length?past-previous[Math.min(current.length,previous.length)-1]:average*(days-current.length);
  // Nunca abaixo do que já está lançado para os próximos dias.
  const scheduled=now.daily.filter(d=>d.future).reduce((sum,d)=>sum+d.expenseCents,0);
  const forecast=current.length>=3&&current.length<days&&total>0?total+Math.max(0,rest,scheduled):null;
  return {month:now.month,days,current,previous:past>0?previous:[],total,average,forecast};
}
function niceStep(value){
  const base=10**Math.floor(Math.log10(Math.max(1,value)));
  return [1,2,2.5,5,10].map(f=>f*base).find(step=>step>=value);
}
// Reembolsos fazem o acumulado descer: a escala usa o maior ponto, não o último.
const spendPeak = series => Math.max(...series.current,...series.previous,series.forecast||0,1);
const chartBox={width:640,height:210,left:46,right:8,top:10,bottom:24};
function spendChart(series){
  // Em janelas largas o desenho é mais comprido, para o gráfico não crescer em altura.
  chartBox.width=innerWidth>=1200?960:640;
  const {width,height,left,right,top,bottom}=chartBox;
  const peak=spendPeak(series);
  const step=niceStep(peak/4),max=step*Math.max(1,Math.ceil(peak/step));
  const slots=Math.max(series.days,series.previous.length);
  const x=i=>left+(width-left-right)*i/Math.max(1,slots-1);
  const y=v=>height-bottom-(height-top-bottom)*Math.max(0,v)/max;
  const line=values=>values.map((v,i)=>`${i?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const grid=Array.from({length:Math.round(max/step)+1},(_,i)=>i*step).map(v=>`<line class="spend-grid" x1="${left}" x2="${width-right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="spend-axis" x="${left-8}" y="${(y(v)+4).toFixed(1)}" text-anchor="end">${hideBalances?'••':v===0?'0':escapeHTML(compactMoney(v).replace('R$','').trim())}</text>`).join('');
  const ticks=[1,5,10,15,20,25,series.days].map(day=>`<text class="spend-axis" x="${x(day-1).toFixed(1)}" y="${height-6}" text-anchor="${day===series.days?'end':'middle'}">${day}</text>`).join('');
  const last=series.current.length-1;
  const area=series.current.length>1?`<path class="spend-area" d="${line(series.current)}L${x(last).toFixed(1)} ${y(0).toFixed(1)}L${left} ${y(0).toFixed(1)}Z"/>`:'';
  const forecast=series.forecast===null?'':`<path class="spend-forecast" d="M${x(last).toFixed(1)} ${y(series.total).toFixed(1)}L${x(series.days-1).toFixed(1)} ${y(series.forecast).toFixed(1)}"/>`;
  const label=hideBalances?'Gasto acumulado no mês (valores ocultos)':`Gasto acumulado em ${monthName(series.month)}: ${money(series.total)}`;
  return `<div class="spend-chart" data-spend-chart><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(label)}">
    <defs><linearGradient id="spend-fill" x1="0" x2="0" y1="0" y2="1"><stop class="spend-stop" offset="0"/><stop class="spend-stop end" offset="1"/></linearGradient></defs>
    ${grid}${ticks}${area}${series.previous.length>1?`<path class="spend-previous" d="${line(series.previous)}"/>`:''}${forecast}
    ${series.current.length>1?`<path class="spend-current" pathLength="1" d="${line(series.current)}"/>`:''}
    <circle class="spend-dot" cx="${x(last).toFixed(1)}" cy="${y(series.total).toFixed(1)}" r="4"/>
    <g class="spend-hover" hidden><line class="spend-cursor" y1="${top}" y2="${height-bottom}"/><circle class="spend-dot" r="4"/></g>
  </svg><div class="spend-tip" hidden></div></div>`;
}
function moveSpendTip(event){
  const chart=event.target.closest?.('[data-spend-chart]');
  const series=chart&&spendSeries();
  if(!series)return;
  const svg=chart.querySelector('svg'),box=svg.getBoundingClientRect();
  const {width,left,right}=chartBox,slots=Math.max(series.days,series.previous.length);
  const sx=(event.clientX-box.left)/box.width*width;
  const i=Math.max(0,Math.min(slots-1,Math.round((sx-left)/(width-left-right)*(slots-1))));
  const x=left+(width-left-right)*i/Math.max(1,slots-1);
  const hover=chart.querySelector('.spend-hover'),tip=chart.querySelector('.spend-tip');
  hover.removeAttribute('hidden');
  hover.querySelector('line').setAttribute('x1',x);hover.querySelector('line').setAttribute('x2',x);
  const dot=hover.querySelector('circle'),shown=series.current[i];
  dot.toggleAttribute('hidden',shown===undefined);
  if(shown!==undefined){
    // Reaproveita a escala do ponto final para posicionar o marcador.
    const peak=spendPeak(series),step=niceStep(peak/4),max=step*Math.max(1,Math.ceil(peak/step));
    dot.setAttribute('cx',x);dot.setAttribute('cy',chartBox.height-chartBox.bottom-(chartBox.height-chartBox.top-chartBox.bottom)*Math.max(0,shown)/max);
  }
  const line=(month,value)=>value===undefined?'':`<span><i>${escapeHTML(monthName(month))}</i>${displayMoney(value)}</span>`;
  tip.innerHTML=`<strong>Dia ${i+1}</strong>${line(series.month,shown)}${line(shiftMonth(series.month,-1),series.previous[i])}`;
  tip.hidden=false;
  const offset=x/width*box.width;
  tip.style.left=`${Math.max(0,Math.min(box.width-tip.offsetWidth,offset-tip.offsetWidth/2))}px`;
}
function hideSpendTip(event){
  const chart=event.target.closest?.('[data-spend-chart]');
  if(!chart||chart.contains(event.relatedTarget))return;
  chart.querySelector('.spend-tip').hidden=true;
  chart.querySelector('.spend-hover').setAttribute('hidden','');
}
main.addEventListener('pointermove',moveSpendTip);
main.addEventListener('pointerout',hideSpendTip);
function hojeMoney(){
  const finances=overviewFinance(),series=spendSeries();
  const month=state.financeCurrent?.month||localDay().slice(0,7);
  // Com valores ocultos, nem o sinal do mês aparece.
  const negative=!hideBalances&&finances.balance<0;
  const untouched=!finances.income&&!finances.expense&&!series?.total&&!series?.previous.at(-1);
  if(untouched)return `<section class="panel hoje-money finance-panel is-empty">
    <div class="hoje-head"><h2>Dinheiro em ${escapeHTML(monthName(month))}</h2>${sectionLink('finance','Finanças')}</div>
    <div class="hoje-empty"><p>Registre um gasto ou importe o extrato do banco em Finanças. O gráfico do mês aparece aqui.</p>${button('Novo lançamento','add-finance','plus','button outline')}</div></section>`;
  let spentNote='';
  if(series?.previous.length&&!hideBalances){
    const same=series.previous[Math.min(series.current.length,series.previous.length)-1];
    const diff=series.total-same;
    spentNote=diff===0?`igual a ${monthName(shiftMonth(month,-1))} até aqui`:`${displayMoney(Math.abs(diff))} a ${diff<0?'menos':'mais'} que ${monthName(shiftMonth(month,-1))} até aqui`;
  }
  const hasSpend=series&&(series.total>0||series.previous.length);
  const top=(state.financeCurrent?.categories||[]).slice(0,3);
  const legend=hasSpend?`<div class="spend-legend"><span class="key-current">${escapeHTML(monthName(month))}</span>${series.previous.length?`<span class="key-previous">${escapeHTML(monthName(shiftMonth(month,-1)))}</span>`:''}${series.forecast===null?'':`<span class="key-forecast">previsão: ${displayMoney(series.forecast)}</span>`}</div>`:'';
  return `<section class="panel hoje-money finance-panel">
    <div class="hoje-head"><h2>${hideBalances?'Resultado de':negative?'Faltou em':'Sobrou em'} ${escapeHTML(monthName(month))}</h2><div class="hoje-head-actions">${balanceButton()}${sectionLink('finance','Finanças')}</div></div>
    <strong class="finance-balance${negative?' negative':''}"${hideBalances?'':` data-count="${Number(finances.balance)}"`}>${displayMoney(finances.balance)}</strong>
    <dl class="hoje-stats">
      <div><dt>Entrou</dt><dd>${displayMoney(finances.income)}</dd></div>
      <div><dt>Saiu</dt><dd>${displayMoney(finances.expense)}</dd>${spentNote?`<small>${spentNote}</small>`:''}</div>
      ${series?`<div><dt>Média por dia</dt><dd>${displayMoney(Math.round(series.average))}</dd><small>em ${plural(series.current.length,'dia','dias')}</small></div>`:''}
    </dl>
    ${hasSpend?`${legend}${spendChart(series)}`:`<div class="hoje-empty"><p>Os gastos de ${escapeHTML(monthName(month))} aparecem aqui conforme forem registrados.</p>${button('Novo lançamento','add-finance','plus','button outline')}</div>`}
    ${top.length?`<ul class="hoje-categories">${top.map(c=>`<li><span>${escapeHTML(c.name)}</span><strong>${displayMoney(c.amountCents)}</strong>${meter(percent(c.amountCents,top[0].amountCents),100,{tone:c.tone,label:`${c.name} em relação ao maior gasto`,compact:true})}</li>`).join('')}</ul>`:''}
    <small class="finance-source">${escapeHTML(finances.source)}</small>
  </section>`;
}
function hojeNext(){
  const h=state.hub,rows=[];
  const now=new Date().toTimeString().slice(0,5);
  if(h.modules.tasks!==false)for(const t of h.tasks.filter(t=>!t.done&&t.due_date&&daysUntil(t.due_date)<=0))
    rows.push({sort:daysUntil(t.due_date)<0?'00:00':'99:00',when:daysUntil(t.due_date)<0?'Atrasada':'Hoje',title:t.title,view:'tasks',icon:'check',warn:daysUntil(t.due_date)<0});
  if(h.modules.calendar!==false)for(const e of window.kitoAgenda.occurrences(h.events,localDay(),localDay()).filter(e=>!e.time||(e.end_time||e.time)>=now))
    rows.push({sort:e.time||'00:00',when:e.time||'Hoje',title:e.title,view:'calendar',icon:'calendar'});
  if(h.modules.routine!==false)for(const r of h.routines.filter(r=>!r.done&&(!r.time||r.time>=now)))
    rows.push({sort:r.time||'99:99',when:r.time||'Hoje',title:r.title,view:'routine',icon:'repeat'});
  rows.sort((a,b)=>a.sort.localeCompare(b.sort));
  const bills=openBills().slice(0,3);
  const list=rows.slice(0,bills.length?4:7);
  const showAgenda=h.modules.tasks!==false||h.modules.routine!==false||h.modules.calendar!==false;
  if(!showAgenda&&!bills.length)return '';
  return `<section class="panel hoje-next">
    ${showAgenda?`<div class="hoje-head"><h2>Próximos</h2>${h.modules.routine!==false?sectionLink('routine','Rotina'):sectionLink('tasks','Tarefas')}</div>
    ${list.length?`<ul class="hoje-list">${list.map(r=>`<li><a href="#${r.view}" data-view="${r.view}"><time class="${r.warn?'warn':''}">${escapeHTML(r.when)}</time><span>${text(r.title)}</span>${icon(r.icon,15)}</a></li>`).join('')}</ul>${rows.length>list.length?`<p class="hoje-more">e mais ${rows.length-list.length}</p>`:''}`:`<div class="hoje-empty"><p>Nada mais marcado para hoje.</p>${h.modules.tasks!==false?button('Nova tarefa','add-task','plus','button outline'):''}</div>`}`:''}
    ${bills.length?`<h3>A pagar</h3><ul class="hoje-list">${bills.map(b=>`<li><a href="#finance" data-view="finance"><time class="${daysUntil(b.due_on)<=1?'warn':''}">${escapeHTML(dueText(b.due_on))}</time><span>${text(b.description)}</span><strong>${displayMoney(b.amount_cents)}</strong></a></li>`).join('')}</ul>`:''}
  </section>`;
}
// Os próximos sete dias: o que vence em cada um, de tarefas e contas.
function hojeWeek(){
  const {modules,tasks}=state.hub;
  const withTasks=modules.tasks!==false,withBills=modules.finance!==false,withEvents=modules.calendar!==false;
  if(!withTasks&&!withBills&&!withEvents)return '';
  const bills=openBills();
  const days=Array.from({length:7},(_,i)=>{
    const date=new Date();date.setDate(date.getDate()+i);
    const day=localDayOf(date);
    const items=[
      ...(withEvents?window.kitoAgenda.occurrences(state.hub.events,day,day).map(e=>({view:'calendar',kind:'event',title:e.time?`${e.time} ${e.title}`:e.title})):[]),
      ...(withBills?bills.filter(b=>b.due_on===day).map(b=>({view:'finance',kind:'bill',title:b.description})):[]),
      ...(withTasks?tasks.filter(t=>!t.done&&t.due_date?.slice(0,10)===day).map(t=>({view:'tasks',kind:'task',title:t.title})):[])
    ];
    const weekday=i===0?'Hoje':new Intl.DateTimeFormat('pt-BR',{weekday:'short'}).format(date).replace('.','');
    return `<li class="${i===0?'today':''}"><p><span>${weekday}</span><strong>${date.getDate()}</strong></p>
      ${items.slice(0,2).map(item=>`<a href="#${item.view}" data-view="${item.view}" class="week-item ${item.kind}" title="${escapeHTML(item.title)}">${text(item.title)}</a>`).join('')}
      ${items.length>2?`<small>mais ${items.length-2}</small>`:items.length?'':'<small>Livre</small>'}</li>`;
  }).join('');
  return `<section class="panel hoje-week" aria-label="Próximos sete dias"><ol>${days}</ol></section>`;
}
function hojeShortcuts(){
  if(state.hub.modules.shortcuts===false)return '';
  const links=state.hub.shortcuts.slice(0,6);
  return `<section class="panel hoje-links"><div class="hoje-head"><h2>Atalhos</h2>${sectionLink('shortcuts','Todos')}</div>
    ${links.length?`<ul>${links.map(s=>`<li><a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${icon('link',15)}<span>${text(s.label)}</span></a></li>`).join('')}</ul>`
      :`<div class="hoje-empty"><p>Guarde aqui os sites que você abre todo dia.</p>${button('Adicionar atalho','add-shortcut','plus','button outline')}</div>`}</section>`;
}
function hojeJobs(){
  const pending=state.jobs.filter(j=>j.status==='pending_review').sort((a,b)=>(b.match_score??-1)-(a.match_score??-1)).slice(0,3);
  return `<section class="panel hoje-jobs review-panel">
    <div class="hoje-head"><h2>Vagas novas para você</h2>${sectionLink('vagas','Vagas')}</div>
    ${state.hub.automation?.daily_search&&lastSearchText(state.hub.automation.last_search)?`<p class="hoje-note">${escapeHTML(lastSearchText(state.hub.automation.last_search))}</p>`:''}
    ${pending.length?`<div class="job-list">${pending.map(j=>`<button type="button" class="job-row job-compact" data-action="job-detail" data-id="${j.id}">${companyTile(j.company)}<span class="job-name"><strong>${text(j.title)}</strong><small>${text(j.company)}</small></span>${Number.isInteger(j.match_score)?`<span class="hoje-score ${toneClass(scoreTone(j.match_score))}" title="Aderência estimada">${j.match_score}/100</span>`:''}</button>`).join('')}</div>`
    :state.jobs.length?'<div class="hoje-empty"><p>Nenhuma vaga esperando revisão.</p></div>':!state.hub.job_preferences?.keywords?`<div class="hoje-empty"><p>Conte o que você procura e o Kito busca vagas para você.</p>${button('Responder perguntas','restart-onboarding','spark','button outline')}</div>`:`<div class="hoje-empty"><p>Salve uma vaga pelo link do anúncio para acompanhar a candidatura.</p>${button('Adicionar vaga','add-job','plus','button outline')}</div>`}
  </section>`;
}
function hojeMail(){
  const unread=Number(state.mailStatus?.unread||0);
  const thread=state.mailThreads[0],replied=state.jobs.find(j=>j.status==='submitted'&&j.stage==='replied');
  const latest=thread?`${thread.messages?.at(-1)?.from||'Remetente'}: ${thread.subject||'(sem assunto)'}`:replied?`${replied.company} respondeu sobre ${replied.title}`:'';
  const connected=state.mailStatus?.connected;
  return `<a class="panel hoje-mail" href="#correio" data-view="correio">
    <span class="hoje-head"><span class="hoje-title">Correio</span>${icon('mail',18)}</span>
    ${unread?`<strong class="hoje-big">${unread}</strong><span>${unread===1?'e-mail não lido':'e-mails não lidos'}</span>`:`<span class="hoje-quiet">${!state.mailStatus?'Consultando…':connected?'Nenhum e-mail não lido.':state.mailStatus.configured?'Conecte seu e-mail para ver as respostas aqui.':'Suas candidaturas saem pelo e-mail que você já usa.'}</span>`}
    ${latest?`<small>${escapeHTML(latest)}</small>`:''}
  </a>`;
}
// Resumo da Saúde: só o que foi registrado de verdade.
function hojeHealth(){
  if(state.hub.modules.health===false)return '';
  const h=state.hub.health,weights=h.weights,meal=h.meals.at(-1);
  const latest=weights.at(-1),change=latest&&weights.length>1?(latest.grams-weights[0].grams)/1000:null;
  const sleep=h.sleep?`Sono ${sleepHours(h.sleep)}${h.sleep.day===localDay()?'':` em ${shortDay(h.sleep.day)}`}`:'';
  const extras=[sleep,meal?`${text(meal.title)} às ${meal.time}`:''].filter(Boolean);
  let spark='';
  if(change!==null){
    const grams=weights.map(w=>w.grams),low=Math.min(...grams),span=Math.max(...grams)-low||1;
    spark=`<svg class="hoje-spark" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path d="${grams.map((g,i)=>`${i?'L':'M'}${(4+i/(grams.length-1)*292).toFixed(1)} ${(36-(g-low)/span*32).toFixed(1)}`).join('')}"/></svg>`;
  }
  return `<section class="panel hoje-health"><div class="hoje-head"><h2>Saúde</h2>${sectionLink('health','Abrir')}</div>
    ${latest?`<p class="hoje-weight"><strong>${decimal(latest.grams/1000)} kg</strong>${change?`<span>${decimal(Math.abs(Math.round(change*10)/10))} kg a ${change<0?'menos':'mais'}</span>`:''}</p>${spark}`
      :'<p class="hoje-health-empty">Salve seu peso e altura para acompanhar aqui.</p>'}
    ${extras.length?`<p class="hoje-health-extras">${extras.map(e=>`<span>${e}</span>`).join('')}</p>`:''}</section>`;
}
// Dicas: uma por vez, só as que combinam com o que a pessoa ainda não configurou. "Entendi" a esconde para sempre.
const TIPS = [
  { id:'busca', text:'Aperte Ctrl K em qualquer tela para buscar uma vaga, abrir um módulo ou criar uma tarefa sem tirar a mão do teclado.' },
  { id:'correio', when:()=>state.mailStatus?.configured&&!state.mailStatus.connected, text:'Conecte o Gmail para ver respostas de recrutadores e responder sem sair do Kito.', go:'correio', label:'Conectar Gmail' },
  { id:'banco', when:()=>state.hub.modules.finance!==false&&state.banking&&!(state.banking.items||[]).length, text:'Conecte seu banco em Dinheiro e os gastos entram sozinhos, já separados por categoria.', go:'finance', label:'Abrir Dinheiro' },
  { id:'rotina', when:()=>state.hub.modules.routine!==false&&!state.hub.routines.length, text:'Dê um horário às atividades da rotina e o Kito avisa no Windows na hora certa.', go:'routine', label:'Montar rotina' },
  { id:'busca-diaria', when:()=>state.hub.automation&&!state.hub.automation.daily_search, text:'Ligue a busca diária de vagas: o Kito procura de manhã e avisa só quando achar algo com a sua cara.', go:'settings-vagas', label:'Ligar busca diária' },
  { id:'celular', when:()=>state.sync&&!state.sync.account, text:'Crie uma conta em Configurações e entre com ela no app do celular para ver as mesmas tarefas e finanças nos dois.', go:'settings-conta', label:'Criar conta' },
  { id:'bandeja', text:'Fechar a janela não encerra o Kito: ele continua na bandeja do Windows para lembrar da rotina e avisar de vagas novas.' },
  { id:'pergunta', when:()=>state.hub.modules.finance!==false, text:'Em Dinheiro, use "Pergunte ao Kito" para saber, por exemplo, onde você gastou mais neste mês.', go:'finance', label:'Perguntar' },
  { id:'vagas', text:'Nenhuma candidatura sai sem a sua aprovação. Abra a vaga, confira o anúncio e só então aprove.' }
];
let tipOffset = 0;
const tipsDone = () => { try { return new Set(JSON.parse(localStorage.getItem('kito.tipsDone') || '[]')); } catch { return new Set(); } };
function tipHTML() {
  const done = tipsDone();
  const list = TIPS.filter(t => !done.has(t.id) && (!t.when || t.when()));
  if (!list.length) return '';
  const tip = list[tipOffset % list.length];
  return `<aside class="hoje-tip" aria-label="Dica do Kito">${icon('sparkle',18)}<p>${escapeHTML(tip.text)}</p><span class="hoje-tip-actions">${tip.go?`<button type="button" class="button outline" data-action="go-${tip.go}">${escapeHTML(tip.label)}</button>`:''}${list.length>1?'<button type="button" class="button subtle" data-action="tip-next">Outra dica</button>':''}<button type="button" class="button subtle" data-action="tip-done" data-id="${tip.id}">Entendi</button></span></aside>`;
}
function overviewView(){
  const hour=new Date().getHours();
  const greeting=hour<5?'Boa noite':hour<12?'Bom dia':hour<18?'Boa tarde':'Boa noite';
  const today=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
  const name=state.hub.profile?.name?`, ${escapeHTML(state.hub.profile.name.split(/\s+/)[0])}`:'';
  const showMoney=state.hub.modules.finance!==false,next=hojeNext(),health=hojeHealth();
  return `<div class="hoje">
    <section class="dashboard-intro">
      <div class="intro-content"><h1>${greeting}${name}</h1><p>${escapeHTML(today.charAt(0).toUpperCase()+today.slice(1))}. ${hojeSummary()}</p></div>
      ${state.hub.modules.tasks!==false?`<div class="intro-actions"></div>`:''}
    </section>
    ${tipHTML()}
    <div class="hoje-grid">
      ${hojeWeek()}${showMoney?hojeMoney():''}${next}${health}${hojeJobs()}${hojeMail()}${hojeShortcuts()}
    </div>
  </div>`;
}
// Larguras via CSSOM e, só ao entrar na página, a entrada em sequência e a contagem do saldo.
function decorateHoje(entering){
  const root=main.querySelector('.hoje');
  if(!root||!entering||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  main.classList.remove('view-enter');
  root.classList.add('hoje-enter');
  setTimeout(()=>root.classList.remove('hoje-enter'),1400);
  const value=root.querySelector('[data-count]');
  if(!value||hideBalances)return;
  const target=Number(value.dataset.count),started=performance.now();
  const frame=time=>{
    if(!value.isConnected)return;
    const t=Math.max(0,Math.min(1,(time-started)/800));
    value.textContent=displayMoney(Math.round(target*(1-(1-t)**3)));
    if(t<1)requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function jobMatchesFilter(j,f){
  if(f==='all')return true;
  if(f==='internship')return isInternship(j);
  // Filtros do funil: "stage:interview", "stage:waiting" e "follow-up" (cobrança vencida).
  if(f==='follow-up')return followUpDue(j);
  if(f.startsWith('stage:'))return j.status==='submitted'&&(j.stage||'waiting')===f.slice(6);
  return j.status===f;
}
const JOB_SORTS=[['recent','Mais recentes'],['score','Maior aderência']];
function jobSort(){const saved=state.jobSort||localStorage.getItem('kito.jobSort');return JOB_SORTS.some(([key])=>key===saved)?saved:'recent';}
const isNewJob=j=>j.status==='pending_review'&&Date.now()-(Date.parse(j.created_at)||0)<86400000;
function filteredJobs(){
  const query=state.jobSearch.trim().toLocaleLowerCase('pt-BR');
  const time=j=>Date.parse(j.created_at)||0,score=j=>Number.isInteger(j.match_score)?j.match_score:-1;
  const day=j=>new Date(time(j)).setHours(0,0,0,0);
  // Entre as que chegaram no mesmo dia, as que mais combinam vêm primeiro.
  const recent=(a,b)=>day(b)-day(a)||score(b)-score(a)||time(b)-time(a);
  const byScore=(a,b)=>score(b)-score(a)||time(b)-time(a);
  return state.jobs.filter(j=>jobMatchesFilter(j,state.jobFilter)&&`${j.company||''} ${j.title||''} ${j.source||''} ${j.requirements||''}`.toLocaleLowerCase('pt-BR').includes(query))
    .sort(jobSort()==='score'?byScore:recent);
}
function jobResultsMarkup(jobs){
  if(!jobs.length&&state.searching)return `<div class="empty-state" role="status"><span class="empty-art">${icon('search',24)}</span><h3>Procurando vagas para você…</h3><p>Costuma levar menos de um minuto. Pode continuar usando o Kito.</p></div>`;
  return jobs.length?jobs.map(j=>{
    const actions=[];
    if(['pending_review','approved','needs_action','failed'].includes(j.status))actions.push(`<button type="button" role="menuitem" data-action="reject-job" data-id="${j.id}">${icon('close',15)}<span>Descartar vaga</span></button>`);
    if(!['submitting','submitted'].includes(j.status))actions.push(`<button type="button" role="menuitem" class="is-destructive" data-action="delete-job" data-id="${j.id}">${icon('trash',15)}<span>Excluir do histórico</span></button>`);
    const menu=actions.length?`<details class="row-menu"><summary class="quiet-icon" aria-label="Mais ações para ${escapeHTML(j.title)}" title="Mais ações">${icon('dots',17)}</summary><div class="row-menu-pop" role="menu">${actions.join('')}</div></details>`:'';
    return `<div class="job-list-item">${jobRow(j)}<div class="job-list-actions">${menu}</div></div>`;
  }).join(''):empty('Nenhuma vaga encontrada',state.jobs.length?'Tente outro filtro ou termo de busca.':'Use “Buscar vagas” ou adicione uma pelo link do anúncio.','add-job','Adicionar vaga');
}
function updateJobResults(){
  const table=main.querySelector('.job-table');
  if(!table)return;
  const filtered=filteredJobs();
  table.querySelectorAll(':scope > .job-list-item, :scope > .empty-state').forEach(el=>el.remove());
  table.insertAdjacentHTML('beforeend',jobResultsMarkup(filtered));
  const note=main.querySelector('.count-note');
  if(note)note.textContent=plural(filtered.length,'oportunidade','oportunidades');
}
// Resumo da busca automática diária (ver automation.mjs).
const clockTime = iso => new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'}).format(new Date(iso));
function lastSearchText(last){
  if(!last?.at)return '';
  const d=new Date(last.at),day=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const when=`${day===localDay()?'hoje':fmtDate(day)} às ${clockTime(last.at)}`;
  if(last.status==='ok')return `Última: ${when}, ${last.added?plural(last.added,'vaga nova','vagas novas'):'nenhuma vaga nova'}`;
  if(last.status==='config')return 'Pausada: defina suas áreas e palavras-chave';
  return `Última tentativa ${when} falhou. Nova tentativa em 30 min`;
}
function autoSearchNote(){
  const a=state.hub.automation;if(!a)return '';
  const paused=a.daily_search&&a.last_search?.status==='config';
  const status=a.daily_search?`Busca automática todo dia às ${escapeHTML(a.search_time)}`:'Busca automática desligada';
  const detail=a.daily_search?lastSearchText(a.last_search):'Ligue para receber vagas todas as manhãs';
  return `<div class="auto-search-note ${paused?'is-warning':''} ${a.daily_search?'':'is-off'}" role="status">${icon('clock',15)}<span><strong>${status}</strong>${detail?`<small>${escapeHTML(detail)}</small>`:''}</span>${a.daily_search&&a.last_search?.status==='ok'?'<button type="button" class="auto-search-action" data-action="last-auto-run">Detalhes</button>':''}<button type="button" class="auto-search-action" data-action="go-automation">${a.daily_search&&!paused?'Ajustar':paused?'Definir áreas':'Ligar'}</button></div>`;
}

// Acompanhamento: funil das candidaturas enviadas e as que pedem cobrança.
function funnelPanel(){
  const f=state.funnel;if(!f?.submitted)return '';
  const steps=[['submitted','Enviadas',f.submitted],['stage:replied','Responderam',f.replied],['stage:interview','Entrevista',f.interview],['stage:offer','Proposta',f.offer]];
  const due=state.jobs.filter(followUpDue).sort((a,b)=>Date.parse(a.submitted_at)-Date.parse(b.submitted_at));
  const stepMarkup=steps.map(([filter,label,count],i)=>`${i?`<span class="funnel-arrow" aria-hidden="true">${icon('chevron',14)}</span>`:''}<button type="button" class="funnel-step ${state.jobFilter===filter?'is-active':''} ${count?'':'is-empty'}" data-action="job-filter" data-filter="${filter}" aria-pressed="${state.jobFilter===filter}"><strong>${count}</strong><span>${label}</span></button>`).join('');
  const dueRows=due.slice(0,3).map(j=>`<div class="follow-up-row"><div><strong>${escapeHTML(j.title)}</strong><small>${escapeHTML(j.company)} · enviada há ${plural(daysSince(j.submitted_at),'dia','dias')}${j.follow_ups?` · ${j.follow_ups}ª cobrança feita`:''}</small></div><div class="follow-up-actions"><button type="button" class="button outline small-button" data-action="snooze-follow-up" data-id="${j.id}" title="Lembrar de novo em 3 dias">Depois</button><button type="button" class="button primary small-button" data-action="follow-up" data-id="${j.id}">Cobrar</button></div></div>`).join('');
  return `<section class="panel funnel-panel" aria-label="Acompanhamento das candidaturas">
    <div class="funnel-head"><h2>Acompanhamento</h2>${f.closed?`<button type="button" class="funnel-closed" data-action="job-filter" data-filter="stage:closed">${plural(f.closed,'encerrada','encerradas')}</button>`:''}</div>
    <div class="funnel-steps">${stepMarkup}</div>
    ${due.length?`<div class="follow-up-list"><h3>${icon('clock',15)} Hora de cobrar <span>${due.length}</span></h3>${dueRows}${due.length>3?`<button type="button" class="follow-up-more" data-action="job-filter" data-filter="follow-up">Ver todas (${due.length})</button>`:''}</div>`:''}
  </section>`;
}

function jobsView(){
  const filters=[['all','Todas'],['pending_review','Para revisar'],['internship','Estágios'],['approved','Aprovadas'],['submitting','Processando'],['needs_action','Ação necessária'],['failed','Falhas'],['submitted','Enviadas'],['rejected','Rejeitadas']];
  const filtered=filteredJobs();
  return `${pageHeading('Vagas & propostas','Analise oportunidades e acompanhe cada candidatura.',`<div class="job-heading-actions">${button('Buscar vagas','search-new-jobs','search')}${button('Adicionar vaga','add-job','plus','button outline')}${button('Histórico','history','clock','button outline')}</div>`)}${autoSearchNote()}${funnelPanel()}<div class="work-topline"><div class="searchbox">${icon('search',18)}<input id="job-search" placeholder="Buscar por empresa ou cargo" aria-label="Buscar oportunidades" value="${escapeHTML(state.jobSearch)}"></div><label class="sort-select"><span>Ordenar</span><select id="job-sort" aria-label="Ordenar vagas">${JOB_SORTS.map(([key,label])=>`<option value="${key}" ${jobSort()===key?'selected':''}>${label}</option>`).join('')}</select></label><span class="count-note" role="status" aria-live="polite">${plural(filtered.length,'oportunidade','oportunidades')}</span></div><div class="filter-bar" role="group" aria-label="Filtrar vagas">${filters.filter(([key])=>key==='all'||key==='pending_review'||key===state.jobFilter||state.jobs.some(j=>jobMatchesFilter(j,key))).map(([key,label])=>`<button class="filter ${state.jobFilter===key?'selected':''}" aria-pressed="${state.jobFilter===key}" data-action="job-filter" data-filter="${key}">${label}${key==='pending_review'&&state.counts.pending_review?` <span>${state.counts.pending_review}</span>`:key!=='all'&&state.jobs.some(j=>jobMatchesFilter(j,key))?` <span class="filter-n">${state.jobs.filter(j=>jobMatchesFilter(j,key)).length}</span>`:''}</button>`).join('')}</div><section class="panel job-table"><div class="table-heading"><span>OPORTUNIDADE</span><span>STATUS</span><span></span></div>${jobResultsMarkup(filtered)}</section>`;
}

const mailDate = value => {
  const date = new Date(Number(value));
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', {
    day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'
  }).format(date) : '';
};
const senderName = from => String(from || '').replace(/<[^>]*>/g,'').replace(/^["'\s]+|["'\s]+$/g,'') || String(from || '').replace(/[<>]/g,'') || 'Remetente';
const mailWhen = value => {
  const date = new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return '';
  const days = Math.floor((new Date().setHours(0,0,0,0) - new Date(date).setHours(0,0,0,0)) / 86400000);
  if (days <= 0) return new Intl.DateTimeFormat('pt-BR', { hour:'2-digit', minute:'2-digit' }).format(date);
  if (days === 1) return 'Ontem';
  if (days < 7) return new Intl.DateTimeFormat('pt-BR', { weekday:'short' }).format(date).replace('.','');
  return new Intl.DateTimeFormat('pt-BR', { day:'2-digit', month:'short' }).format(date).replace('.','');
};
const MAIL_FILTERS = [['all','Todas'],['tracked','Candidaturas'],['unread','Não lidas']];
function updateMailBadge() {
  const badge = $('#nav-mail-unread');
  if (!badge) return;
  const unread = Number(state.mailStatus?.unread || 0);
  badge.textContent = unread;
  badge.hidden = unread === 0;
  updateNotificationBadge();
}
// Caixa de entrada (sino): grupos do que pede atenção, em painel ancorado no canto direito.
const NOTIF_TABS = [['all','Todas'],['vagas','Vagas'],['correio','Correio'],['lembretes','Lembretes']];
let notificationTab = 'all';
const sinceLabel = iso => { if (!iso || Number.isNaN(Date.parse(iso))) return ''; const d = daysSince(iso); return d === 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };
function notificationGroups() {
  const groups = [];
  const pendingJobs = (state.jobs || []).filter(j => j.status === 'pending_review');
  const pending = Math.max(state.counts?.pending_review || 0, pendingJobs.length);
  if (pending) groups.push({ tab:'vagas', icon:'briefcase', tone:'blue', title:'Vagas para revisar', sub:'Confira o anúncio antes de aprovar', go:'vagas', count:pending,
    rows: pendingJobs.map(j => ({ key:`job:${j.id}`, tile:companyTile(j.company), title:j.title, meta:`${j.company || ''}${Number.isInteger(j.match_score) ? ` · ${j.match_score}/100 aderência` : ''}`, time:sinceLabel(j.created_at), action:'job-detail', id:j.id })) });
  const due = (state.jobs || []).filter(followUpDue);
  if (due.length) groups.push({ tab:'vagas', icon:'clock', tone:'orange', title:'Candidaturas sem resposta', sub:'Hora de cobrar com uma mensagem curta', go:'vagas', count:due.length,
    rows: due.map(j => ({ key:`fu:${j.id}:${j.follow_ups || 0}`, tile:companyTile(j.company), title:j.company || j.title, meta:j.title, time:`enviada ${sinceLabel(j.last_follow_up_at || j.submitted_at)}`, action:'follow-up', id:j.id })) });
  const unread = Number(state.mailStatus?.unread || 0);
  if (unread) groups.push({ tab:'correio', icon:'mail', tone:'indigo', title:'Correio', sub:'Respostas de recrutadores', go:'correio', count:unread,
    rows: [{ key:`mail:${unread}`, tile:iconTile('mail','indigo',{round:true}), title:plural(unread, 'e-mail não lido', 'e-mails não lidos'), meta:'Abrir o Correio do Kito', time:'', action:'go-correio' }] });
  const overdue = (state.hub?.tasks || []).filter(t => !t.done && t.due_date && t.due_date.slice(0, 10) < localDay());
  if (overdue.length) groups.push({ tab:'lembretes', icon:'check', tone:'red', title:'Tarefas atrasadas', sub:'Resolva ou reagende', go:'tasks', count:overdue.length,
    rows: overdue.map(t => ({ key:`task:${t.id}`, tile:iconTile('check','red',{round:true}), title:t.title, meta:`Prazo: ${t.due_date.slice(0, 10).split('-').reverse().join('/')}`, time:sinceLabel(t.due_date.slice(0, 10) + 'T12:00:00'), action:'go-tasks' })) });
  const banks = (state.banking?.items || []).filter(i => i.last_error);
  if (banks.length) groups.push({ tab:'lembretes', icon:'wallet', tone:'green', title:'Conexões bancárias com erro', sub:'Abra Finanças e sincronize novamente', go:'finance', count:banks.length,
    rows: banks.map(b => ({ key:`bank:${b.id}:${b.last_error}`, tile:iconTile('bank','green',{round:true}), title:b.institution || 'Instituição', meta:b.last_error, time:sinceLabel(b.last_synced_at), action:'go-finance' })) });
  return groups;
}
// "Marcar tudo como visto" guarda as chaves vistas neste aparelho; o contador mostra só o que é novo.
function seenNotifications() { try { return new Set(JSON.parse(localStorage.getItem('kito.notificationsSeen') || '[]')); } catch { return new Set(); } }
// Uma chave por pendência: quando a contagem supera as linhas (lista ainda não carregada, e-mails), completa com chaves numeradas.
function notificationKeys() {
  return notificationGroups().flatMap(g => {
    const keys = g.rows.map(r => r.key);
    for (let i = keys.length; i < g.count; i++) keys.push(`${g.go}:${g.icon}:${i + 1}`);
    return keys;
  });
}
function updateNotificationBadge() {
  const badge = $('#topbar-pending');
  if (!badge) return;
  const seen = seenNotifications();
  const total = notificationKeys().filter(k => !seen.has(k)).length;
  badge.textContent = total > 99 ? '99+' : total;
  badge.hidden = total === 0;
}
function notificationPanelHTML() {
  const groups = notificationGroups();
  const seen = seenNotifications();
  const shown = groups.filter(g => notificationTab === 'all' || g.tab === notificationTab);
  const tabCount = tab => groups.filter(g => tab === 'all' || g.tab === tab).reduce((s, g) => s + g.count, 0);
  const row = r => `<button type="button" class="notif-row ${seen.has(r.key) ? 'is-seen' : ''}" data-action="${r.action}" ${r.id != null ? `data-id="${escapeHTML(String(r.id))}"` : ''}>${r.tile}<span class="notif-row-text"><span class="notif-row-top"><strong>${escapeHTML(r.title || '')}</strong>${r.time ? `<time>${escapeHTML(r.time)}</time>` : ''}</span><small>${escapeHTML(r.meta || '')}</small></span></button>`;
  const card = g => `<article class="notif-card"><header class="notif-card-head">${iconTile(g.icon, g.tone)}<span class="notif-card-title"><strong>${escapeHTML(g.title)}</strong><small>${escapeHTML(g.sub)}</small></span><button type="button" class="notif-icon-btn" data-action="go-${g.go}" aria-label="Abrir ${escapeHTML(g.title)}" title="Abrir">${icon('chevron', 16)}</button></header>
    <div class="notif-card-body">${g.rows.slice(0, 4).map(row).join('')}${g.rows.length > 4 ? `<button type="button" class="notif-more" data-action="go-${g.go}">Ver mais ${g.rows.length - 4}</button>` : ''}</div></article>`;
  const unseen = notificationKeys().some(k => !seen.has(k));
  return `<header class="notif-head"><span class="notif-head-title">${icon('inbox', 20)}<strong>Caixa de entrada</strong></span>
      <span class="notif-head-actions"><button type="button" class="notif-icon-btn" data-notif="seen" aria-label="Marcar tudo como visto" title="Marcar tudo como visto" ${unseen ? '' : 'disabled'}>${icon('check', 16)}</button><button type="button" class="notif-icon-btn" data-notif="close" aria-label="Fechar" title="Fechar">${icon('close', 16)}</button></span></header>
    <nav class="notif-tabs" role="tablist" aria-label="Filtrar notificações">${NOTIF_TABS.map(([id, label]) => { const n = tabCount(id); return `<button type="button" role="tab" class="notif-tab" data-notif-tab="${id}" aria-selected="${notificationTab === id}">${label}${n ? `<span>${n}</span>` : ''}</button>`; }).join('')}</nav>
    <div class="notif-scroll">${shown.length ? shown.map(card).join('') : `<div class="notif-empty">${iconTile('check', 'green', { size:'lg', round:true })}<strong>Tudo em dia</strong><small>Nada pedindo sua atenção aqui.</small></div>`}</div>`;
}
function closeNotifications({ restoreFocus = false } = {}) {
  const panel = $('#notification-panel');
  if (!panel) return;
  panel.remove();
  const bell = $('.notification-button');
  bell?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) bell?.focus();
}
function toggleNotifications() {
  if ($('#notification-panel')) return closeNotifications({ restoreFocus: true });
  const bell = $('.notification-button');
  const panel = document.createElement('section');
  panel.id = 'notification-panel';
  panel.className = 'notification-panel';
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Caixa de entrada');
  panel.innerHTML = notificationPanelHTML();
  const rect = bell.getBoundingClientRect();
  panel.style.top = `${Math.round(rect.bottom + 8)}px`;
  panel.style.right = `${Math.max(12, Math.round(window.innerWidth - rect.right))}px`;
  panel.addEventListener('click', event => {
    const tab = event.target.closest('[data-notif-tab]');
    if (tab) { notificationTab = tab.dataset.notifTab; panel.innerHTML = notificationPanelHTML(); panel.querySelector(`[data-notif-tab="${notificationTab}"]`)?.focus(); return; }
    const ctl = event.target.closest('[data-notif]');
    if (ctl?.dataset.notif === 'close') return closeNotifications({ restoreFocus: true });
    if (ctl?.dataset.notif === 'seen') {
      try { localStorage.setItem('kito.notificationsSeen', JSON.stringify(notificationKeys())); } catch {}
      panel.innerHTML = notificationPanelHTML(); updateNotificationBadge(); toast('Tudo marcado como visto.'); return;
    }
    // Ações dos itens seguem para o listener global (abrir vaga, cobrar, ir à aba); o painel fecha.
    if (event.target.closest('[data-action]')) closeNotifications();
  });
  document.body.append(panel);
  bell.setAttribute('aria-expanded', 'true');
  (panel.querySelector('[aria-selected="true"]') || panel).focus();
}
document.addEventListener('click', event => {
  const panel = $('#notification-panel');
  if (panel && !panel.contains(event.target) && !event.target.closest('.notification-button')) closeNotifications();
}, true);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#notification-panel')) { event.preventDefault(); event.stopPropagation(); closeNotifications({ restoreFocus: true }); }
}, true);
window.addEventListener('resize', () => closeNotifications());
function renderMailIfVisible() {
  updateMailBadge();
  if (state.hub) renderNav(spaceForView()?.title || labels[state.view]);
  if (state.view === 'correio' && state.hub && !editingInProgress()) render();
  // Na tela Hoje troca só o bloco do Correio, para não redesenhar o gráfico.
  const tile = state.view === 'overview' && state.hub && main.querySelector('.hoje-mail');
  if (!tile) return;
  const next = document.createElement('template');
  next.innerHTML = hojeMail().trim();
  const fresh = next.content.firstElementChild;
  if (fresh.innerHTML === tile.innerHTML) return;
  const focused = document.activeElement === tile;
  tile.replaceWith(fresh);
  if (focused) fresh.focus({ preventScroll: true });
}
let mailRequestId = 0;
let mailAuthAttemptId = 0;
let mailThreadRequestId = 0;
async function refreshMail({inbox=false}={}) {
  const requestId = ++mailRequestId;
  const authAttemptId = mailAuthAttemptId;
  try {
    const status = await api('/api/mail/status');
    if (requestId !== mailRequestId || authAttemptId !== mailAuthAttemptId) return;
    state.mailStatus = status;
    state.mailError = status.error || (status.connected ? '' : state.mailError);
    if (!state.mailConnecting) state.mailConnecting = Boolean(status.connecting);
    state.mailLoading = Boolean(inbox && status.connected);
    if (!status.connected) { state.mailThreads = []; state.mailThread = null; }
    renderMailIfVisible();
    if (inbox && status.connected) {
      const result = await api('/api/mail/inbox');
      if (requestId !== mailRequestId || authAttemptId !== mailAuthAttemptId) return;
      state.mailThreads = result.threads || [];
    }
  } catch (error) {
    if (requestId === mailRequestId && authAttemptId === mailAuthAttemptId) state.mailError = error.message;
    throw error;
  } finally {
    if (requestId === mailRequestId) {
      state.mailLoading = false;
      renderMailIfVisible();
    }
  }
}
async function connectMail() {
  if (state.mailConnecting || state.mailCancelling) return;
  const attemptId = ++mailAuthAttemptId;
  state.mailConnecting = true;
  state.mailCancelling = false;
  state.mailError = '';
  renderMailIfVisible();
  try {
    const result = await api('/api/mail/connect', {});
    if (attemptId !== mailAuthAttemptId) return;
    state.mailStatus = result.status;
    state.mailConnecting = false;
    state.mailError = result.status?.error || '';
    renderMailIfVisible();
    try {
      await api('/api/mail/sync', {});
      if (attemptId !== mailAuthAttemptId) return;
      await refreshMail({ inbox:true });
      if (attemptId !== mailAuthAttemptId) return;
      await load({ silent:true });
      if (attemptId !== mailAuthAttemptId) return;
      toast('Gmail conectado. Candidaturas aprovadas sincronizadas.');
    } catch (error) {
      if (attemptId !== mailAuthAttemptId) return;
      state.mailError = `Gmail conectado, mas não foi possível sincronizar. ${error.message}`;
      renderMailIfVisible();
    }
  } catch (error) {
    if (attemptId !== mailAuthAttemptId) return;
    state.mailError = error.message || 'Não foi possível conectar ao Gmail. Tente novamente.';
    try {
      const status = await api('/api/mail/status');
      if (attemptId !== mailAuthAttemptId) return;
      state.mailStatus = status;
      if (status.error) state.mailError = status.error;
      state.mailConnecting = Boolean(status.connecting);
    } catch {}
  } finally {
    if (attemptId === mailAuthAttemptId) {
      state.mailConnecting = Boolean(state.mailStatus?.connecting);
      state.mailCancelling = false;
      renderMailIfVisible();
    }
  }
}
document.addEventListener('toggle',event=>{if(event.target.matches?.('.bank-advanced'))state.bankAdvanced=event.target.open;else if(event.target.matches?.('.mail-advanced'))state.mailAdvanced=event.target.open;else if(event.target.matches?.('.settings-more'))state.openDetails[event.target.open?'add':'delete'](event.target.dataset.section);},true);
// Campo inválido dentro de uma parte recolhida abre a parte, para o aviso aparecer.
document.addEventListener('invalid',event=>{const fold=event.target.closest?.('details.settings-more');if(fold)fold.open=true;},true);
async function cancelMailConnect() {
  if (!state.mailConnecting || state.mailCancelling) return;
  const attemptId = ++mailAuthAttemptId;
  state.mailCancelling = true;
  state.mailError = '';
  renderMailIfVisible();
  try {
    const result = await api('/api/mail/connect/cancel', {});
    if (attemptId !== mailAuthAttemptId) return;
    const status = result.status || {};
    state.mailStatus = status;
    state.mailConnecting = Boolean(status.connecting);
    state.mailCancelling = false;
    state.mailError = status.connected ? '' : (status.error || 'Autorização cancelada. Você pode tentar novamente.');
    renderMailIfVisible();
    if (status.connected) toast('Gmail conectado.');
  } catch (error) {
    if (attemptId !== mailAuthAttemptId) return;
    state.mailCancelling = false;
    let statusError = '';
    try {
      const status = await api('/api/mail/status');
      if (attemptId !== mailAuthAttemptId) return;
      state.mailStatus = status;
      state.mailConnecting = Boolean(status.connecting);
      statusError = status.error || '';
    } catch {}
    state.mailError = `Não foi possível cancelar a autorização. ${statusError || error.message}`;
    renderMailIfVisible();
  }
}
async function openMailThread(id) {
  const requestId = ++mailThreadRequestId;
  state.mailThreadLoading = true;
  renderMailIfVisible();
  try {
  const result = await api(`/api/mail/threads/${encodeURIComponent(id)}`);
  if (requestId !== mailThreadRequestId) return;
  state.mailThread = result.thread;
  state.mailDraft = '';
  // Ler a conversa não altera dados; marcar como lida é uma ação explícita (POST).
  if ((state.mailStatus?.linked || []).some(link => link.threadId === result.thread.id)) {
    await api(`/api/mail/threads/${encodeURIComponent(result.thread.id)}/read`, {}).catch(() => {});
  }
  const status = await api('/api/mail/status');
  if (requestId === mailThreadRequestId) state.mailStatus = status;
  } finally {
    if (requestId === mailThreadRequestId) {
      state.mailThreadLoading = false;
      renderMailIfVisible();
    }
  }
}
function mailView() {
  const status = state.mailStatus;
  const connected = Boolean(status?.connected);
  const pending = Number(status?.pending || 0);
  const unread = Number(status?.unread || 0);
  const pendingAlerts = Number(status?.alerts?.pending || 0);
  const uncertainAlerts = Number(status?.alerts?.uncertain || 0);
  const failedAlerts = Number(status?.alerts?.failed || 0);
  const linked = status?.linked || [];
  const tracked = id => linked.find(item => item.threadId === id);
  const filter = MAIL_FILTERS.some(([key]) => key === state.mailFilter) ? state.mailFilter : 'all';
  const threads = state.mailThreads.filter(thread => {
    const search = state.mailSearch.trim().toLowerCase();
    if (filter === 'tracked' && !tracked(thread.id)) return false;
    if (filter === 'unread' && !tracked(thread.id)?.unread) return false;
    return !search || `${thread.subject} ${thread.snippet} ${thread.messages?.at(-1)?.from || ''}`.toLowerCase().includes(search);
  });
  const thread = state.mailThread;
  const selected = thread?.id || '';
  const threadList = threads.map(item => {
    const relation = tracked(item.id);
    const last = item.messages?.at(-1);
    const who = relation?.company || senderName(last?.from);
    return `<button type="button" class="mail-thread-row ${selected===item.id?'is-selected':''} ${relation?.unread?'is-unread':''}" data-action="mail-open-thread" data-id="${escapeHTML(item.id)}">
      <span class="mail-thread-avatar">${escapeHTML(who.slice(0,1).toUpperCase())}</span>
      <span class="mail-thread-info"><span class="mail-thread-title">${text(who)}</span><strong>${text(item.subject || '(sem assunto)')}</strong><small>${text(item.snippet || last?.body || '')}</small>${relation?`<em class="mail-tag">${icon('briefcase',12)} ${text(relation.title || 'Candidatura')}</em>`:''}</span>
      <span class="mail-thread-meta"><time>${mailWhen(item.updatedAt)}</time>${relation?.unread?'<i aria-label="Resposta não lida"></i>':''}</span>
    </button>`;
  }).join('');
  const conversation = thread ? `<section class="mail-conversation" aria-label="Conversa selecionada">
      <div class="mail-conversation-top"><div><h2>${text(thread.subject || '(sem assunto)')}</h2>${tracked(thread.id)?`<p><span class="mail-tag">${icon('briefcase',12)} Candidatura</span> ${text(tracked(thread.id).company)} · ${text(tracked(thread.id).title)}</p>`:''}</div><button type="button" class="button outline" data-action="mail-close-thread">${icon('close',15)} Fechar</button></div>
      <div class="mail-message-stack">${(thread.messages||[]).map(message=>`<article class="mail-message"><span class="mail-thread-avatar">${escapeHTML(senderName(message.from).slice(0,1).toUpperCase())}</span><div class="mail-message-main"><div class="mail-message-heading"><div><strong>${text(senderName(message.from))}</strong><small>Para ${text(message.to)}</small></div><time>${mailDate(message.date)}</time></div><div class="mail-message-body">${text(message.body)}</div></div></article>`).join('')}</div>
      <form data-form="mail-reply" data-id="${escapeHTML(thread.id)}" class="mail-reply"><p class="mail-reply-to">${icon('mail',15)}<span>Para: <strong>${thread.replyTo?escapeHTML(thread.replyTo):'destinatário não identificado'}</strong></span></p><label class="form-field"><span class="sr-only">Responder nesta conversa</span><textarea name="message" maxlength="16000" rows="4" required placeholder="Escreva sua resposta...">${escapeHTML(state.mailDraft)}</textarea></label><div class="mail-reply-foot"><small>Enviado por ${text(status?.email || 'sua conta Gmail')} só depois que você clicar em enviar.</small><button type="submit" class="button primary">${icon('arrow',15)} Enviar resposta</button></div></form>
    </section>` : `<section class="mail-conversation mail-placeholder">${icon('inbox',28)}<h2>Selecione uma conversa</h2><p>Leia as mensagens e responda aos recrutadores aqui no Kito.</p></section>`;

  return `${pageHeading('Correio','Candidaturas, respostas e conversas em um só lugar.',connected?button('Sincronizar agora','mail-sync','refresh','button outline'):'')}
    ${connected||!status?.configured?'':`<section class="mail-summary" aria-label="Situação das candidaturas"><div><span>Conta de envio</span><strong>${text(status?.email || 'Nenhuma conta conectada')}</strong><small><i class="mail-indicator ${connected?'is-on':''}"></i> ${connected?'Gmail conectado':state.mailCancelling?'Cancelando autorização...':state.mailConnecting?'Autorização em andamento':'Aguardando conexão'}</small></div><div><span>Aguardando envio</span><strong>${pending}</strong><small>Já aprovadas por e-mail</small></div><div><span>Respostas novas</span><strong>${unread}</strong><small>De recrutadores acompanhados</small></div></section>`}
    ${state.mailError?`<div class="mail-alert" role="alert">${icon('shield',17)}<span>${text(state.mailError)}</span></div>`:''}
    ${status?.configured && (pendingAlerts || uncertainAlerts || failedAlerts) ? `<div class="mail-alert" role="status">${icon('inbox',17)}<span>${pendingAlerts ? `${pendingAlerts} ${pendingAlerts===1?'aviso de vaga aguardando envio':'avisos de vagas aguardando envio'}. ` : ''}${uncertainAlerts ? `${uncertainAlerts} ${uncertainAlerts===1?'aviso aguardando confirmação do Gmail':'avisos aguardando confirmação do Gmail'}. ` : ''}${failedAlerts ? `${failedAlerts} ${failedAlerts===1?'aviso não enviado':'avisos não enviados'} (verifique a conexão).` : ''}</span></div>` : ''}
    ${!status?`<section class="panel mail-setup"><h2>Carregando Gmail...</h2><p>Consultando o estado da conexão.</p></section>`:!connected?`<section class="panel mail-setup"><h2>Envie pelo e-mail que você já usa</h2><p>Ao aprovar uma candidatura por e-mail, o Kito deixa a mensagem pronta no Gmail, no Outlook ou no seu app de e-mail. Você anexa o currículo e envia. Não precisa configurar nada.</p>
      <details class="mail-change-config mail-advanced" ${state.mailAdvanced||status.configured?'open':''}><summary>Avançado: conectar o Gmail dentro do Kito</summary><p>Autorize ${text(status.email || 'sua conta Gmail')} para enviar candidaturas aprovadas, acompanhar respostas e responder diretamente pelo aplicativo.</p>
      ${!status.configured
        ? `<form data-form="mail-configure" class="mail-config-form"><label class="form-field"><span>Client ID do Google OAuth (aplicativo para computador)</span><input type="text" name="clientId" placeholder="123456789-xxxxx.apps.googleusercontent.com" required autocomplete="off" spellcheck="false" maxlength="220"></label><label class="form-field"><span>Client Secret do Google OAuth</span><input type="password" name="clientSecret" placeholder="Cole o Client Secret gerado pelo Google" required autocomplete="new-password" spellcheck="false" maxlength="512"></label><button type="submit" class="button primary">${icon('check',16)} Salvar credenciais</button></form>`
        : !status.credentialsReady
          ? `<form data-form="mail-configure" class="mail-config-form"><p>O Client ID já está salvo. Informe o Client Secret correspondente para concluir a configuração.</p><label class="form-field"><span>Client Secret do Google OAuth</span><input type="password" name="clientSecret" placeholder="Cole o Client Secret gerado pelo Google" required autocomplete="new-password" spellcheck="false" maxlength="512"></label><button type="submit" class="button primary">${icon('check',16)} Salvar Client Secret</button></form>`
          : `<div class="mail-connect-actions"><button type="button" class="button primary" data-action="mail-connect" ${state.mailConnecting || state.mailCancelling?'disabled':''}>${icon('link',16)} ${state.mailConnecting?'Aguardando autorização...':'Conectar Gmail'}</button>${state.mailConnecting?`<button type="button" class="button outline" data-action="mail-connect-cancel" ${state.mailCancelling?'disabled':''}>${state.mailCancelling?'Cancelando...':'Cancelar'}</button>`:''}</div><details class="mail-change-config"><summary>Alterar credenciais OAuth</summary><form data-form="mail-configure" class="mail-config-form"><label class="form-field"><span>Novo Client ID (opcional)</span><input type="text" name="clientId" autocomplete="off" spellcheck="false" maxlength="220" placeholder="Deixe vazio para manter o atual"></label><label class="form-field"><span>Client Secret</span><input type="password" name="clientSecret" placeholder="Informe o novo Client Secret" required autocomplete="new-password" spellcheck="false" maxlength="512"></label><button type="submit" class="button outline">Atualizar credenciais</button></form></details>`
      }      <p class="mail-setup-guide">No Google Cloud, ative a Gmail API, configure a tela de consentimento OAuth e crie um ID OAuth do tipo <strong>Aplicativo para computador</strong>. O Google gera um Client ID e um Client Secret para esse cliente. Informe os dois campos. O segredo fica protegido pelo armazenamento criptografado do Windows. Se o projeto estiver em modo de teste, inclua ${text(status.email || 'sua conta Gmail')} como usuário de teste.</p></details></section>`:`<div class="mail-connected-bar"><div><i class="mail-indicator is-on"></i> <span><strong>${text(status?.email || 'Gmail')}</strong> conectado</span>${pending?`<span class="mail-chip">${plural(pending,'aguardando envio','aguardando envio')}</span>`:''}${unread?`<span class="mail-chip is-blue">${plural(unread,'resposta nova','respostas novas')}</span>`:''}</div><button type="button" data-action="mail-disconnect" class="button subtle">Desconectar</button></div>
      <section class="mail-layout ${thread?'has-thread':''}"><div class="panel mail-inbox"><div class="card-heading"><h2>Caixa de entrada</h2>${state.mailLoading?'<span class="tiny-note">Atualizando...</span>':`<span class="tiny-note">${plural(threads.length,'conversa','conversas')}</span>`}</div>${state.mailLoading&&!threads.length?'<div class="list-skeleton" aria-hidden="true"><i class="skel"></i><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>':''}<div class="searchbox mail-search">${icon('search',17)}<input id="mail-search" type="search" aria-label="Pesquisar mensagens" placeholder="Buscar na caixa de entrada" value="${escapeHTML(state.mailSearch)}"></div><div class="filter-bar mail-filters" role="group" aria-label="Filtrar conversas">${MAIL_FILTERS.map(([key,label])=>`<button type="button" class="filter ${filter===key?'selected':''}" aria-pressed="${filter===key}" data-action="mail-filter" data-filter="${key}">${label}</button>`).join('')}</div><div class="mail-thread-list">${threadList || `<div class="mail-list-empty">${state.mailLoading?'Buscando mensagens...':filter==='all'&&!state.mailSearch?'Sua caixa de entrada está vazia.':'Nenhuma conversa neste filtro.'}</div>`}</div></div>${conversation}</section>`}
  `;
}
// ── Calendário ──
const EVENT_COLORS=[['blue','Azul'],['purple','Roxo'],['pink','Rosa'],['red','Vermelho'],['orange','Laranja'],['green','Verde'],['teal','Turquesa'],['gray','Cinza']];
const EVENT_REMINDERS=[['-1','Sem aviso'],['0','Na hora'],['10','10 minutos antes'],['30','30 minutos antes'],['60','1 hora antes'],['120','2 horas antes']];
const eventWhen=e=>e.time?(e.end_time?`${e.time} – ${e.end_time}`:e.time):'Dia todo';
// O que cai em cada dia do intervalo: compromissos, prazos de tarefas e contas a pagar.
function calendarItems(from,to){
  const {modules,events=[],tasks,calendar_bills=[],bill_payments=[]}=state.hub,days=new Map();
  const push=(day,item)=>{if(!days.has(day))days.set(day,[]);days.get(day).push(item);};
  for(const e of window.kitoAgenda.occurrences(events,from,to))
    push(e.day,{kind:'event',id:e.id,title:e.title,tone:e.color,time:e.time,when:eventWhen(e),detail:[window.kitoAgenda.repeatLabel(e),e.notes].filter(Boolean).join(' · ')});
  if(modules.tasks!==false)for(const t of tasks){
    const day=t.due_date?.slice(0,10);
    if(day&&day>=from&&day<=to)push(day,{kind:'task',id:t.id,title:t.title,tone:'gray',time:'',done:Boolean(t.done),when:t.done?'Feita':'Prazo',detail:'Tarefa'});
  }
  if(modules.finance!==false){
    const paid=new Set(bill_payments.map(p=>`${p.bill_id}:${p.month}`));
    for(const b of calendar_bills)
      for(const day of window.kitoAgenda.eventDays({date:b.due_on,repeat:b.repeat_monthly?'monthly':'none'},from,to)){
        const done=paid.has(`${b.id}:${day.slice(0,7)}`);
        push(day,{kind:'bill',id:b.id,title:b.description,tone:'orange',time:'',done,when:done?'Paga':'A pagar',detail:`Conta · ${displayMoney(b.amount_cents)}`});
      }
  }
  return days;
}
const calendarDayLabel=day=>{const label=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long'}).format(new Date(`${day}T12:00:00`));return label.charAt(0).toUpperCase()+label.slice(1);};
function calendarView(){
  const today=localDay(),month=state.calMonth||today.slice(0,7);
  const selected=state.calDay&&state.calDay.startsWith(month)?state.calDay:month===today.slice(0,7)?today:`${month}-01`;
  state.calMonth=month;state.calDay=selected;
  const cells=window.kitoAgenda.monthGrid(month),items=calendarItems(cells[0],cells.at(-1));
  const title=`${monthName(month)} de ${month.slice(0,4)}`;
  const grid=cells.map(day=>{
    const list=items.get(day)||[];
    const classes=['cal-day',day.startsWith(month)?'':'outside',day===today?'today':'',day===selected?'selected':'',[0,6].includes(window.kitoAgenda.weekday(day))?'weekend':''].filter(Boolean).join(' ');
    const label=`${calendarDayLabel(day)}${list.length?`: ${list.map(i=>i.title).join(', ')}`:''}`;
    return `<button type="button" class="${classes}" data-action="cal-day" data-day="${day}" aria-label="${escapeHTML(label)}" aria-pressed="${day===selected}">
      <span class="cal-number">${Number(day.slice(8))}</span>
      <span class="cal-chips">${list.slice(0,3).map(i=>`<span class="cal-chip ${toneClass(i.tone)} ${i.kind}${i.done?' done':''}">${i.time?`<b>${i.time}</b> `:''}${escapeHTML(i.title)}</span>`).join('')}${list.length>3?`<span class="cal-more">+${list.length-3}</span>`:''}</span></button>`;
  }).join('');
  const chosen=items.get(selected)||[];
  const row=i=>`<li class="cal-item ${toneClass(i.tone)}${i.done?' done':''}">
    <span class="cal-bar" aria-hidden="true"></span>
    <div><small>${escapeHTML(i.when)}</small><strong>${text(i.title)}</strong>${i.detail?`<p>${escapeHTML(i.detail)}</p>`:''}</div>
    ${i.kind==='event'
      ?`<span class="cal-actions"><button type="button" class="quiet-icon" data-action="edit-event" data-id="${i.id}" aria-label="Editar ${escapeHTML(i.title)}" title="Editar">${icon('note',16)}</button><button type="button" class="quiet-icon" data-action="delete-event" data-id="${i.id}" aria-label="Excluir ${escapeHTML(i.title)}" title="Excluir">${icon('trash',16)}</button></span>`
      :`<a class="quiet-icon" href="#${i.kind==='task'?'tasks':'finance'}" data-view="${i.kind==='task'?'tasks':'finance'}" aria-label="Abrir ${escapeHTML(i.title)}" title="Abrir">${icon('chevron',16)}</a>`}
  </li>`;
  return `${pageHeading('Calendário','Seus compromissos, prazos e contas no mesmo lugar.',button('Novo compromisso','add-event'))}
    <div class="cal-layout">
      <section class="panel cal-month" aria-label="${escapeHTML(title)}">
        <div class="cal-head"><h2>${escapeHTML(title.charAt(0).toUpperCase()+title.slice(1))}</h2>
          <div class="cal-nav"><button type="button" class="icon-button cal-prev" data-action="cal-month" data-step="-1" aria-label="Mês anterior">${icon('chevron',16)}</button><button type="button" class="button subtle small-button" data-action="cal-month" data-step="0">Hoje</button><button type="button" class="icon-button" data-action="cal-month" data-step="1" aria-label="Próximo mês">${icon('chevron',16)}</button></div></div>
        <div class="cal-weekdays" aria-hidden="true">${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(d=>`<span>${d}</span>`).join('')}</div>
        <div class="cal-grid">${grid}</div>
      </section>
      <aside class="panel cal-side" aria-live="polite">
        <h2>${escapeHTML(calendarDayLabel(selected))}</h2>
        ${chosen.length?`<ul class="cal-list">${chosen.map(row).join('')}</ul>`:'<p class="cal-empty">Dia livre.</p>'}
        <button type="button" class="button outline" data-action="add-event">${icon('plus',16)}<span>Marcar neste dia</span></button>
      </aside>
    </div>`;
}
function eventForm(entry){
  const e=entry||{date:state.view==='calendar'&&state.calDay?state.calDay:localDay(),color:'blue',remind_min:30,repeat:'none',weekdays:''};
  const value=v=>`value="${escapeHTML(v||'')}"`;
  const chosen=String(e.weekdays||'').split(',');
  const option=(key,label,current)=>`<option value="${key}" ${String(current)===key?'selected':''}>${label}</option>`;
  return `${field('O que é?','title','Ex.: Terapia','text',true,`maxlength="120" ${value(e.title)}`)}
    <div class="event-when">${field('Data','date','','date',true,value(e.date))}${field('Começa','time','','time',false,value(e.time))}${field('Termina','end_time','','time',false,value(e.end_time))}</div>
    <div class="dialog-field-pair"><label class="form-field"><span>Repetir</span><select name="repeat">${[['none','Não repetir'],['weekly','Toda semana'],['monthly','Todo mês'],['yearly','Todo ano']].map(([k,l])=>option(k,l,e.repeat)).join('')}</select></label>
      <label class="form-field"><span>Avisar no Windows</span><select name="remind_min">${EVENT_REMINDERS.map(([k,l])=>option(k,l,e.remind_min)).join('')}</select></label></div>
    <fieldset class="event-weekdays"><legend>Em quais dias da semana?</legend><div>${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((d,i)=>`<label><input type="checkbox" name="weekdays" value="${i}" ${chosen.includes(String(i))?'checked':''}><span>${d}</span></label>`).join('')}</div><small>Sem marcar nada, repete no mesmo dia da semana da data.</small></fieldset>
    <fieldset class="event-colors"><legend>Cor</legend><div>${EVENT_COLORS.map(([k,l])=>`<label class="${toneClass(k)}" title="${l}"><input type="radio" name="color" value="${k}" aria-label="${l}" ${e.color===k?'checked':''}><span></span></label>`).join('')}</div></fieldset>
    <label class="form-field"><span>Notas (opcional)</span><textarea name="notes" rows="2" maxlength="2000" placeholder="Endereço, o que levar…">${escapeHTML(e.notes||'')}</textarea></label>`;
}
function tasksView(){
  const tasks=state.hub.tasks;
  const open=tasks.filter(t=>!t.done);
  const today=localDay();
  const groups=[
    ['Atrasadas',open.filter(t=>t.due_date && t.due_date.slice(0,10)<today),'overdue'],
    ['Hoje',open.filter(t=>t.due_date && t.due_date.slice(0,10)===today)],
    ['Próximas',open.filter(t=>!t.due_date || t.due_date.slice(0,10)>today)],
    ['Concluídas',tasks.filter(t=>t.done)]
  ].filter(([title,items,kind])=>items.length||(kind!=='overdue'&&title!=='Concluídas'));
  const quick=`<form data-form="task-quick" class="task-quick" autocomplete="off"><span class="task-quick-icon">${icon('plus',17)}</span><input name="title" id="task-quick-input" maxlength="200" required placeholder="Nova tarefa… (termine com &quot;hoje&quot; ou &quot;amanhã&quot; para dar um prazo)" aria-label="Adicionar tarefa rápida"><button type="submit" class="button outline">Adicionar</button></form>`;
  return `${pageHeading('Tarefas','Seu ritmo, suas prioridades.',button('Nova tarefa','add-task'))}${quick}
    ${tasks.length?`<div class="list-summary"><span><strong>${open.length}</strong> em aberto</span><span><strong>${tasks.length-open.length}</strong> concluídas</span></div>`:''}
    ${tasks.length?groups.map(([title,items,kind])=>`<section class="panel content-panel task-group ${kind==='overdue'?'is-overdue':''}">${cardHeading(title,note(`${items.length} ${items.length===1?'tarefa':'tarefas'}`))}<div class="task-list expanded">${items.length?items.map(t=>taskRow(t)).join(''):'<p class="task-group-empty">Nenhuma tarefa nesta seção.</p>'}</div></section>`).join(''):
      `<section class="panel content-panel">${empty('Tudo livre por aqui','Escreva a primeira tarefa no campo acima.')}</section>`}`;
}
function routineView(){const rs=state.hub.routines,done=rs.filter(r=>r.done).length;return `${pageHeading('Rotina','Marque suas atividades conforme o dia acontece.',button('Nova atividade','add-routine'))}<section class="routine-summary"><div><span>Hoje, ${fmtDate(localDay())}</span><strong>${rs.length?`${done} / ${rs.length}`:'—'}</strong><p>${rs.length?'atividades concluídas':'Sua rotina começa aqui'}</p></div><div class="routine-graphic"><progress class="progress-meter" value="${percent(done,rs.length)}" max="100" aria-label="Progresso da rotina de hoje"></progress><span>${percent(done,rs.length)}% do dia</span></div></section><section class="panel content-panel">${cardHeading('Atividades de hoje',note(state.hub.automation?.routine_reminders&&rs.some(r=>r.time)?'Reinicia a cada dia · lembretes no Windows ligados':'Reinicia a cada dia'))}<div class="task-list expanded">${rs.length?rs.map(r=>routineRow(r)).join(''):empty('Ainda sem rotina','Adicione atividades com horários para acompanhar diariamente.','add-routine','Adicionar atividade')}</div></section>`;}
function transactionRow(t){return `<div class="transaction-row">${t.type==='income'?iconTile('income','green',{round:true}):categoryTile(t.category,{round:true})}<div class="transaction-name"><strong>${text(t.description)}</strong><small>${text(t.category)} · ${fmtDate(t.occurred_on)}</small></div><strong class="transaction-value ${t.type}">${t.type==='income'?'+':'−'} ${displayMoney(t.amount_cents)}</strong><button class="quiet-icon" aria-label="Excluir lançamento ${escapeHTML(t.description)}" data-action="delete-transaction" data-id="${t.id}">${icon('trash',16)}</button></div>`;}
const bankCategories = ['Alimentação', 'Entretenimento', 'Assinaturas e serviços', 'Moradia',
  'Transporte', 'Saúde', 'Educação', 'Compras', 'Tributos e taxas', 'Outras', 'Transferências'];
const financeMonth = () => state.financeMonth || localDay().slice(0, 7);
const monthLabel = month => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
  .format(new Date(`${month}-01T12:00:00`));
const bankCategoryOptions = selected => bankCategories.map(category =>
  `<option value="${escapeHTML(category)}" ${category===selected?'selected':''}>${escapeHTML(category)}</option>`).join('');
const bankFold = (key, title, subtitle, content) => `
  <details class="panel bank-fold" data-bank-section="${key}" ${state.bankExpanded[key]?'open':''}>
    <summary class="bank-fold-header">
      <span class="bank-fold-label"><strong>${title}</strong><small>${subtitle}</small></span>
      <span class="bank-fold-chevron">${icon('chevron',18)}</span>
    </summary>
    <div class="bank-fold-content">${content}</div>
  </details>`;

function bankTransactionRow(t){
  const expense=t.account_type==='CREDIT'?t.amount_cents>0:t.amount_cents<0;
  const direction=expense?'expense':'income';
  const category=t.category_label||t.category_override||t.category||'Outras';
  return `<div class="transaction-row bank-transaction">
    ${expense?categoryTile(category,{round:true}):iconTile('income','green',{round:true})}
    <div class="transaction-name">
      <strong title="${escapeHTML(t.description)}">${text(t.description)}</strong>
      <small>${text(t.institution)} · ${text(t.account_name)} · ${fmtDate(t.occurred_on)}</small>
      <span class="bank-category-label">${text(category)}${t.category_override?' · ajustada':''}</span>
    </div>
    <strong class="transaction-value ${direction}">${expense?'−':'+'} ${displayBankMoney(Math.abs(t.amount_cents),t.currency)}</strong>
    <button type="button" class="quiet-icon bank-edit-category" data-action="edit-bank-category"
      data-id="${escapeHTML(t.id)}" aria-label="Alterar categoria de ${escapeHTML(t.description)}" title="Corrigir categoria">${icon('settings',15)}</button>
  </div>`;
}
function bankTransactionDirection(transaction){
  const expense=transaction.account_type==='CREDIT' ? transaction.amount_cents>0 : transaction.amount_cents<0;
  return expense?'expense':'income';
}
function normalizedBankText(value){
  return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
}
function filteredBankTransactions(){
  const terms=normalizedBankText(state.bankSearch.trim()).split(/\s+/).filter(Boolean);
  return (state.banking?.transactions||[]).filter(t=>{
    if(state.bankDirection!=='all' && bankTransactionDirection(t)!==state.bankDirection)return false;
    const haystack=normalizedBankText([
      t.description,t.institution,t.account_name,t.category_label,t.category_override,t.category,
      t.occurred_on,fmtDate(t.occurred_on),bankMoney(Math.abs(t.amount_cents),t.currency),
      (Number(t.amount_cents)/100).toFixed(2).replace('.',',')
    ].join(' '));
    return terms.every(term=>haystack.includes(term));
  });
}
function bankResultsMarkup(transactions){
  if(transactions.length)return transactions.map(bankTransactionRow).join('');
  return `<p class="bank-inline-empty bank-no-results">${state.bankSearch.trim()||state.bankDirection!=='all'?
    'Nenhuma movimentação corresponde à pesquisa ou ao filtro.':'Sincronize suas conexões para consultar as transações disponíveis.'}</p>`;
}
// Extrato: mês navegado e até 10 linhas por padrão; a busca e "Ver extrato completo" abrem os 180 dias.
function statementRows(){
  const month=financeMovementMonth();
  const searching=Boolean(state.bankSearch.trim());
  const all=filteredBankTransactions();
  const scope=state.bankShowAll||searching?all:all.filter(t=>t.occurred_on?.slice(0,7)===month);
  return {scope,rows:state.bankShowAll||searching?scope.slice(0,200):scope.slice(0,10)};
}
function updateBankResults(){
  const list=main.querySelector('#bank-results');
  if(!list)return;
  const {scope,rows}=statementRows();
  list.innerHTML=bankResultsMarkup(rows);
  const status=main.querySelector('#bank-result-count');
  if(status)status.textContent=`${rows.length} de ${scope.length} ${scope.length===1?'movimentação':'movimentações'}`;
}

function financeCatalog(type){
  const catalog=(state.financeOverview||state.financeCurrent)?.catalog;
  const list=type==='income'?catalog?.income:catalog?.expense;
  if(list?.length)return list;
  return type==='income'
    ? ['Salário','Freelance','Reembolsos','Investimentos','Outras entradas'].map(name=>({name,icon:'',tone:''}))
    : bankCategories.filter(name=>name!=='Transferências').map(name=>({name,icon:'',tone:''}));
}
const categoryOptions = (type, selected) => financeCatalog(type).map(entry =>
  `<option value="${escapeHTML(entry.name)}" ${entry.name===selected?'selected':''}>${escapeHTML(entry.name)}</option>`).join('');
function financeMovementMonth(){return state.financeMonth||localDay().slice(0,7);}
const shiftMonth = (month, offset) => { const [y,m]=month.split('-').map(Number); const d=new Date(Date.UTC(y,m-1+offset,1)); return d.toISOString().slice(0,7); };
// Troca o mês exibido em Finanças sem recarregar o restante do app.
async function showFinanceMonth(month){
  const current=localDay().slice(0,7);
  state.financeMonth=month;
  state.financeCategory='';
  if(!month||month===current){state.financeOverview=state.financeCurrent;render();return;}
  state.financeLoading=true;
  render();
  try{state.financeOverview=await api(`/api/finance/overview?month=${month}`);state.financeError='';}
  catch(error){state.financeError=error.message;toast(error.message,'error');}
  finally{state.financeLoading=false;render();main.querySelector('[data-action="finance-month"][data-value="prev"]')?.focus({preventScroll:true});}
}
// Lançamentos do mês já unificados pelo backend (manual + banco), sem limite artificial.
function financeMovements(){
  const list=(state.financeOverview?.transactions||[]).map(t=>({
    kind:t.source==='bank'?'bank':'manual',id:t.id,description:t.description,date:t.date,amount:t.amountCents,
    type:t.kind==='income'?'income':'expense',refund:t.kind==='refund',category:t.category,icon:t.icon,tone:t.tone,
    original:t.source==='manual'?t.categoryOriginal:'',currency:t.currency,overridden:t.overridden,imported:t.imported,
    account:t.source==='bank'?[t.institution,t.accountName].filter(Boolean).join(' · '):''}));
  const filter=state.financeCategory;
  return list.filter(m=>!filter||m.category===filter);
}
// Mapa dos subtipos de conta do Open Finance para português.
const ACCOUNT_SUBTYPES={CHECKING_ACCOUNT:'Conta corrente',SAVINGS_ACCOUNT:'Poupança',CREDIT_CARD:'Cartão de crédito',
  PAYMENT_ACCOUNT:'Conta de pagamento',INVESTMENT:'Investimentos',LOAN:'Empréstimo',SALARY_ACCOUNT:'Conta salário'};
const accountSubtype = value => ACCOUNT_SUBTYPES[String(value||'').toUpperCase()] || (value?'Conta':'Saldo informado pelo banco');
function financeMovementRow(m){
  const tile=m.type==='income'?finTile({name:m.category,icon:m.icon||'income-other',tone:m.tone||'green'},{round:true})
    :finTile({name:m.category,icon:m.icon,tone:m.tone},{round:true});
  const value=m.kind==='bank'?displayBankMoney(m.amount,m.currency):displayMoney(m.amount);
  const sign=m.type==='income'||m.refund?'+':'−';
  const actions=m.kind==='manual'
    ?`<button type="button" class="quiet-icon" data-action="edit-transaction" data-id="${m.id}" aria-label="Editar ${escapeHTML(m.description)}" title="Editar">${icon('note',16)}</button><button type="button" class="quiet-icon" data-action="delete-transaction" data-id="${m.id}" aria-label="Excluir lançamento ${escapeHTML(m.description)}" title="Excluir">${icon('trash',16)}</button>`
    :`<button type="button" class="quiet-icon" data-action="edit-bank-category" data-id="${escapeHTML(m.id)}" aria-label="Alterar categoria de ${escapeHTML(m.description)}" title="Corrigir categoria">${icon('settings',16)}</button>`;
  return `<div class="list-row finance-movement">${tile}<div class="row-body"><strong>${text(m.description)}</strong><small>${text(m.category)}${m.original&&m.original!==m.category&&m.original!=='Geral'?` · ${text(m.original)}`:''} · ${escapeHTML(fmtDate(m.date))}${m.refund?' · Estorno':''}${m.kind==='bank'?(m.account?` · ${text(m.account)}`:' · Banco'):m.imported?' · Extrato':''}</small></div><span class="row-value transaction-value ${m.type}">${sign} ${value}</span><span class="row-actions">${actions}</span></div>`;
}
// Assistente: o histórico fica só na memória da janela e some ao fechar o Kito.
// Sugestões que mudam com os números do mês: o que sobrou, a maior categoria, orçamento estourado, contas a vencer.
function assistantChips(){
  const ov=state.financeOverview||state.financeCurrent;
  const chips=['No que gastei mais?'];
  if(!ov||!ov.totals)return [...chips,'Onde posso economizar?'];
  const net=Number(ov.totals.netCents)||0;
  const top=(ov.categories||[])[0];
  const over=(ov.budgets||[]).find(b=>b.limitCents>0&&b.spentCents>b.limitCents);
  const prev=ov.comparison?.hasData?Number(ov.comparison.expenseCents)||0:0;
  const spent=Number(ov.totals.expenseCents)||0;
  if(over)chips.push(`Por que estourei o orçamento de ${over.name}?`);
  else if(top&&top.percent>=35)chips.push(`Dá para gastar menos com ${top.name}?`);
  if(prev>0&&spent>prev*1.1)chips.push('Por que gastei mais que no mês passado?');
  if(net>0){
    const step=[5000,2000,1000,500,200,100,50].find(v=>v*100<=net/2);
    chips.push(step?`Dá para investir ${money(step*100).replace(',00','')} este mês?`:'Vale guardar o que sobrou?');
  }else if(spent>0)chips.push('Como fecho o mês no positivo?');
  if((ov.upcoming?.totalCents||0)>0)chips.push('Consigo pagar o que falta este mês?');
  else if((ov.recurring?.monthlyCents||0)>0)chips.push('Vale cortar alguma assinatura?');
  if(chips.length<3)chips.push('Onde posso economizar?');
  return chips.slice(0,4);
}
// Com os valores ocultos, as respostas também escondem as quantias.
const assistantText=value=>escapeHTML(hideBalances?String(value).replace(/R\$\s?[\d.]+(,\d{2})?/g,'••••••'):value);
// Depois de uma resposta da IA, as sugestões seguem o assunto da conversa; antes, valem as do mês.
function assistantNextChips(){
  const last=state.assistant.turns.at(-1);
  return last?.suggestions?.length&&!last.pending?last.suggestions:assistantChips();
}
function assistantMarkup(){
  const a=state.assistant;
  const turns=a.turns.map(t=>`<div class="assistant-turn">
      <p class="assistant-question">${assistantText(t.question)}</p>
      <p class="assistant-answer ${t.error?'is-error':''}">${t.pending?'Pensando…':assistantText(t.error||t.answer.slice(0,t.shown??t.answer.length))}</p>
    </div>`).join('');
  return `<section class="panel finance-assistant" aria-label="Assistente financeiro">
    ${cardHeading('Pergunte ao Kito',button(a.configured?'Chave da IA':'Conectar IA grátis','add-ai-key','settings','button outline'))}
    <div class="assistant-stage" aria-hidden="true"></div>
    ${turns?`<div class="assistant-log" role="log" aria-live="polite">${turns}</div>`:`<p class="finance-empty-line">${a.configured?'Pergunte sobre os seus gastos ou conte um investimento que você quer fazer.':'Sem a IA, o Kito já responde no que você gastou mais. Conecte a IA grátis para pedir opinião e dicas.'}</p>`}
    <div class="assistant-chips">${assistantNextChips().map(q=>`<button type="button" class="assistant-chip" data-action="assistant-ask" data-value="${escapeHTML(q)}" ${a.busy?'disabled':''}>${assistantText(q)}</button>`).join('')}</div>
    <form class="assistant-form" data-form="assistant">
      <input id="assistant-question" name="question" type="text" maxlength="400" required autocomplete="off" aria-label="Sua pergunta sobre finanças" placeholder="Ex.: vale a pena colocar R$ 500 no Tesouro?" value="${escapeHTML(a.draft)}">
      <button type="submit" class="button outline" ${a.busy?'disabled':''}>Perguntar</button>
    </form>
  </section>`;
}
let assistantActor=null;
function mountAssistantActor(){
  if(!window.kitoActor)return;
  assistantActor=assistantActor||window.kitoActor.create({size:64,label:'Kito, o assistente'});
  assistantActor.mount($('.assistant-stage'));
}
const scrollAssistantLog=()=>{const log=$('.assistant-log');if(log)log.scrollTop=log.scrollHeight;};
// Mostra a resposta aos poucos enquanto o Kito fala. Sem animação, aparece inteira.
async function typeAnswer(turn){
  const full=turn.answer.length;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){turn.shown=full;return;}
  assistantActor?.talk(Math.min(5000,full*26+300));
  turn.shown=0;
  while(turn.shown<full){
    turn.shown=Math.min(full,turn.shown+2);
    const node=$('.assistant-log .assistant-turn:last-child .assistant-answer');
    if(!node||state.view!=='finance'){turn.shown=full;return;}
    node.textContent=hideBalances?String(turn.answer.slice(0,turn.shown)).replace(/R\$\s?[\d.]+(,\d{2})?/g,'••••••'):turn.answer.slice(0,turn.shown);
    scrollAssistantLog();
    await new Promise(resolve=>setTimeout(resolve,22));
  }
}
async function askKito(question){
  const a=state.assistant;
  const text=String(question||'').trim();
  if(!text||a.busy)return;
  const turn={question:text,pending:true};
  a.busy=true;a.draft='';a.turns=[...a.turns.slice(-2),turn];render();scrollAssistantLog();
  assistantActor?.mode('think');
  try{
    const history=a.turns.filter(t=>t!==turn&&t.answer).map(t=>({question:t.question,answer:t.answer}));
    const result=await api('/api/finance/assistant',{question:text,history,month:state.financeMonth||localDay().slice(0,7)});
    turn.answer=result.answer;turn.suggestions=result.suggestions||[];
  }catch(error){
    turn.error=error.message;a.draft=text;
  }
  turn.pending=false;a.busy=false;
  if(turn.answer)turn.shown=0;
  if(state.view==='finance'){render();scrollAssistantLog();}
  const home=assistantActor?.mode('idle');
  if(turn.error){await home;assistantActor?.shake();return;}
  home?.then(()=>assistantActor?.hop());
  await typeAnswer(turn);
}
// Esqueleto enquanto o resumo carrega: mantém o layout e evita mostrar números do mês anterior.
function financeSkeleton(){
  const line=(w,h=14)=>`<span class="skel" data-w="${w}" data-h="${h}"></span>`;
  return `<div class="finance-skeleton" role="status" aria-busy="true" aria-label="Carregando suas finanças">
    <section class="panel skel-panel">${line(30,12)}${line(46,34)}${line(70,10)}</section>
    <section class="panel skel-panel">${line(24,14)}<span class="skel skel-chart"></span></section>
    <section class="panel skel-panel">${line(32,14)}${[0,1,2].map(()=>`<div class="skel-row"><span class="skel skel-dot"></span><div>${line(48)}${line(30,10)}</div></div>`).join('')}</section>
  </div>`;
}
function financeView(){
  const ov=state.financeOverview;
  const bank=state.banking||{configured:false,items:[],accounts:[],transactions:[],balanceCents:null};
  const configured=bank.configured;
  const connected=(bank.items||[]).length;
  const accounts=bank.accounts||[];
  const bankTransactions=bank.transactions||[];
  const filteredMovements=filteredBankTransactions();
  const currentMonth=localDay().slice(0,7);
  const month=state.financeMonth||currentMonth;
  const heading=pageHeading('Finanças','Quanto entrou, quanto saiu e para onde foi o seu dinheiro.',`<div class="page-actions">${balanceButton()}${button('Importar extrato','import-statement','download','button outline')}${button('Novo lançamento','add-finance')}</div>`);
  const toolbar=`<div class="finance-toolbar">
    <div class="month-stepper" role="group" aria-label="Mês exibido">
      <button type="button" class="icon-button" data-action="finance-month" data-value="prev" aria-label="Mês anterior">${icon('chevron',16)}</button>
      <strong class="month-stepper-label" aria-live="polite">${escapeHTML(monthLabel(month))}</strong>
      <button type="button" class="icon-button" data-action="finance-month" data-value="next" aria-label="Próximo mês" ${month>=currentMonth?'disabled':''}>${icon('chevron',16)}</button>
      ${month!==currentMonth?`<button type="button" class="button subtle" data-action="finance-month" data-value="current">Mês atual</button>`:''}
    </div>
    ${segmented([['month','Mês'],['six','6 meses']],state.financeRange,'finance-range','Período do resumo')}
  </div>`;
  if(state.financeLoading||(!ov&&!state.financeError))return `${heading}${toolbar}${financeSkeleton()}`;
  if(!ov){
    return `${heading}${toolbar}<section class="panel">${empty('Resumo indisponível',escapeHTML(state.financeError))}</section>`;
  }
  const t=ov.totals, cmp=ov.comparison||{};
  const sources=ov.sources||{};
  const bankSource=sources.bank||{};
  const alerts=[];
  if(state.bankLoadError||state.bankSyncError)alerts.push(`<div class="finance-alert" role="status">${iconTile('refresh','orange',{size:'sm',round:true})}<span>${escapeHTML(state.bankSyncError?`Não foi possível atualizar os bancos. ${state.bankSyncError}`:'Falha ao consultar os bancos. Os números podem estar desatualizados.')}</span></div>`);
  else if(bankSource.connected&&bankSource.stale)alerts.push(`<div class="finance-alert" role="status">${iconTile('clock','orange',{size:'sm',round:true})}<span>${({error:'Uma conexão bancária precisa de atenção.',never_synced:'Há conexões ainda não sincronizadas.',outdated:'Os dados dos bancos têm mais de 24 horas.'})[bankSource.staleReason]||'Os dados dos bancos podem estar desatualizados.'} Os totais podem mudar após sincronizar.</span>${configured?`<button type="button" class="button subtle" data-action="sync-bank">Sincronizar</button>`:''}</div>`);
  if(sources.possibleDuplicates)alerts.push(`<div class="finance-alert" role="status">${iconTile('transfer','gray',{size:'sm',round:true})}<span>${sources.possibleDuplicates} ${sources.possibleDuplicates===1?'lançamento manual parece repetir':'lançamentos manuais parecem repetir'} uma despesa do banco. Exclua o manual se for o mesmo gasto.</span></div>`);
  const incomeTrend=monthTrend(cmp.incomeChangePercent,cmp.incomeChangeCents,{goodWhenUp:true,hasData:cmp.hasData});
  const expenseTrend=monthTrend(cmp.expenseChangePercent,cmp.expenseChangeCents,{goodWhenUp:false,hasData:cmp.hasData});
  const netTrend=monthTrend(cmp.netChangePercent,cmp.netChangeCents,{goodWhenUp:true,hasData:cmp.hasData});
  const flow=Math.max(1,t.incomeCents+t.expenseCents);
  const monthName=new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(`${month}-01T12:00:00`));
  const savings=t.savingsRate==null?'':t.savingsRate>=0?`Você guardou ${t.savingsRate.toLocaleString('pt-BR',{maximumFractionDigits:1})}% do que entrou.`:'Você gastou mais do que entrou.';
  const upcoming=ov.upcoming||{totalCents:0,billsOwedCents:0,recurringDueCents:0};
  const summary=`<section class="finance-summary panel" aria-label="Resumo de ${escapeHTML(monthName)}">
    <div class="finance-result">
      <span class="finance-result-label">Resultado de ${escapeHTML(monthName)}</span>
      <strong class="finance-result-value ${t.netCents<0?'is-negative':''}">${displayMoney(t.netCents)}</strong>
      <div class="finance-result-meta">${trendChip(netTrend)}${savings?`<span>${escapeHTML(savings)}</span>`:''}</div>
      <div class="flow-bar" role="img" aria-label="Entradas ${percent(t.incomeCents,flow)}% e saídas ${percent(t.expenseCents,flow)}% do movimento do mês"><span class="flow-income" data-flow="${percent(t.incomeCents,flow)}"></span><span class="flow-expense" data-flow="${percent(t.expenseCents,flow)}"></span></div>
    </div>
    <div class="finance-flow-list">
      <div class="finance-flow-row">${iconTile('income','green',{round:true})}<div class="row-body"><span>Entrou</span><strong class="income-value">${displayMoney(t.incomeCents)}</strong></div>${trendChip(incomeTrend)}</div>
      <div class="finance-flow-row">${iconTile('expense','orange',{round:true})}<div class="row-body"><span>Saiu</span><strong>${displayMoney(t.expenseCents)}</strong></div>${trendChip(expenseTrend)}</div>
      <div class="finance-flow-row">${iconTile('receipt','red',{round:true})}<div class="row-body"><span>Ainda a pagar</span><strong>${displayMoney(upcoming.totalCents)}</strong></div>${upcoming.recurringDueCents?`<small>inclui ${displayMoney(upcoming.recurringDueCents)} previstos</small>`:''}</div>
    </div>
  </section>`;
  const averages=ov.averages||{};
  const avg=averages.last6||averages.last3;
  const trendPanel=state.financeRange==='six'
    ?`<section class="panel finance-chart-panel">${cardHeading('Últimos 6 meses',`<span class="chart-legend"><span class="legend-dot tone-green"></span>Entrou<span class="legend-dot tone-orange"></span>Saiu</span>`)}
      ${(ov.history||[]).some(m=>m.hasData)?pairChart(ov.history):'<p class="finance-empty-line">Ainda não há meses com movimentação para comparar.</p>'}
      ${avg?`<div class="finance-averages"><div><span>Média mensal de entradas</span><strong>${displayMoney(avg.incomeCents)}</strong></div><div><span>Média mensal de gastos</span><strong>${displayMoney(avg.expenseCents)}</strong></div><div><span>Sobra média</span><strong>${displayMoney(avg.netCents)}</strong></div><small>Médias calculadas com ${avg.months===1?'o mês anterior':`os ${avg.months} meses anteriores`}</small></div>`:''}
    </section>`
    :`<section class="panel finance-chart-panel">${cardHeading('Ritmo do mês',`<span class="chart-legend"><span class="legend-dot tone-orange"></span>Gastos do dia<span class="legend-line"></span>Saldo acumulado</span>`)}
      ${t.movements?dailyChart(ov.daily):'<p class="finance-empty-line">Nenhuma movimentação neste mês. Registre um lançamento ou importe o extrato do banco.</p>'}
    </section>`;
  const categories=ov.categories||[];
  const where=`<section class="panel finance-where">
    ${cardHeading('Para onde foi o dinheiro',state.financeCategory?`<button type="button" class="button subtle" data-action="finance-category" data-value="">Mostrar todas</button>`:'')}
    ${categories.length?`<div class="finance-where-body">${donutChart(categories.map(c=>({label:c.name,value:c.amountCents,tone:TONES.has(c.tone)?c.tone:categoryVisual(c.name).tone})),{size:148,stroke:20,format:v=>displayMoney(v),label:'Gastos por categoria',center:hideBalances?'':compactMoney(t.expenseCents)})}
      <div class="finance-category-list list-plain">${categories.map(c=>`<button type="button" class="finance-category-row ${state.financeCategory===c.name?'is-selected':''}" data-action="finance-category" data-value="${escapeHTML(c.name)}" aria-pressed="${state.financeCategory===c.name}">
        ${finTile(c,{round:true})}
        <span class="finance-category-info"><span class="finance-category-top"><strong>${escapeHTML(c.name)}</strong><span class="finance-category-value">${displayMoney(c.amountCents)}</span></span>
        ${meter(c.percent,100,{tone:TONES.has(c.tone)?c.tone:categoryVisual(c.name).tone,label:`${c.name}: ${c.percent}% dos gastos`,compact:true})}
        <small>${c.percent.toLocaleString('pt-BR',{maximumFractionDigits:1})}% dos gastos · ${c.count} ${c.count===1?'lançamento':'lançamentos'}${c.budgetCents?` · orçamento ${displayMoney(c.budgetCents)}`:''}</small></span>
      </button>`).join('')}</div></div>`:empty('Nenhum gasto neste mês','Quando houver despesas, você verá aqui para onde o dinheiro foi, por categoria.','add-finance','Registrar gasto')}
  </section>`;
  const incomeSources=ov.incomeSources||[];
  const from=`<section class="panel finance-from">${cardHeading('De onde veio')}
    ${incomeSources.length?`<div class="list-plain">${incomeSources.map(s=>`<div class="list-row">${finTile(s,{round:true})}<div class="row-body"><strong>${escapeHTML(s.name)}</strong><small>${s.percent.toLocaleString('pt-BR',{maximumFractionDigits:1})}% das entradas · ${s.count} ${s.count===1?'recebimento':'recebimentos'}</small></div><span class="row-value income-value">${displayMoney(s.amountCents)}</span></div>`).join('')}</div>`:'<p class="finance-empty-line">Nenhuma entrada registrada neste mês.</p>'}
  </section>`;
  const top=ov.topDestinations||[];
  const biggest=`<section class="panel finance-top">${cardHeading('Maiores gastos')}
    ${top.length?`<ol class="list-plain finance-rank">${top.map((d,i)=>`<li class="list-row"><span class="rank-number">${i+1}</span>${finTile({name:d.category,icon:d.icon,tone:d.tone},{size:'sm',round:true})}<div class="row-body"><strong>${escapeHTML(d.name)}</strong><small>${escapeHTML(d.category)} · ${d.count} ${d.count===1?'vez':'vezes'}${d.source==='bank'?' · Banco':''}</small></div><span class="row-value">${displayMoney(d.amountCents)}</span></li>`).join('')}</ol>`:'<p class="finance-empty-line">Os maiores gastos do mês aparecem aqui.</p>'}
  </section>`;
  const budgets=ov.budgets||[];
  const budgetTone={ok:'green',warning:'orange',over:'red'};
  const budgetsMarkup=`<section class="panel finance-budgets">
    ${cardHeading('Orçamentos',button(budgets.length?'Novo orçamento':'Definir orçamento','add-budget','target','button outline'))}
    ${budgets.length?`<div class="list-plain">${budgets.map(b=>`<div class="list-row budget-row">${finTile(b,{round:true})}<div class="row-body"><span class="budget-top"><strong>${escapeHTML(b.name)}</strong><span>${displayMoney(b.spentCents)} <small>de ${displayMoney(b.limitCents)}</small></span></span>${meter(Math.min(b.spentCents,b.limitCents),b.limitCents,{tone:budgetTone[b.status]||'green',label:`${b.name}: ${b.percent}% do orçamento`,compact:true})}<small class="budget-status budget-${escapeHTML(b.status)}">${b.status==='over'?`Passou ${displayMoney(-b.remainingCents)} do limite`:b.status==='warning'?`Restam ${displayMoney(b.remainingCents)} · atenção`:`Restam ${displayMoney(b.remainingCents)}`}</small></div><span class="row-actions"><button type="button" class="quiet-icon" data-action="edit-budget" data-category="${escapeHTML(b.name)}" data-limit="${b.limitCents}" aria-label="Editar orçamento de ${escapeHTML(b.name)}" title="Editar">${icon('note',16)}</button><button type="button" class="quiet-icon" data-action="remove-budget" data-category="${escapeHTML(b.name)}" aria-label="Remover orçamento de ${escapeHTML(b.name)}" title="Remover">${icon('trash',16)}</button></span></div>`).join('')}</div>`
      :'<p class="finance-empty-line">Defina um limite mensal por categoria e acompanhe quanto ainda pode gastar.</p>'}
  </section>`;
  const bills=ov.bills||{bills:[],owedCents:0,paidCents:0};
  const billsMarkup=`<section class="panel bank-due-panel">
    ${cardHeading('Contas a pagar',button('Adicionar conta','add-finance-bill','plus','button outline'))}
    ${bills.bills.length?`<div class="bank-due-list">${bills.bills.map(b=>`
      <div class="bank-due-row ${b.paid?'is-paid':''}">
        <label class="bank-due-check"><input class="custom-check" type="checkbox" data-action="toggle-finance-bill"
          data-id="${b.id}" ${b.paid?'checked':''} aria-label="Marcar ${escapeHTML(b.description)} como ${b.paid?'não paga':'paga'}"></label>
        ${categoryTile(b.category,{size:'sm',round:true})}
        <div class="bank-due-description"><strong>${text(b.description)}</strong><small>${text(b.category)} · Vence ${fmtDate(b.due_on)}${b.repeat_monthly?' · Mensal':''}${b.paid?' · Paga':''}</small></div>
        <strong class="bank-due-amount">${displayMoney(b.amount_cents)}</strong>
        <button class="quiet-icon" data-action="delete-finance-bill" data-id="${b.id}" aria-label="Excluir conta ${escapeHTML(b.description)}" title="Excluir conta">${icon('trash',15)}</button>
      </div>`).join('')}</div><p class="bank-due-total"><span>Em aberto</span><strong>${displayMoney(bills.owedCents)}</strong><span>Pagas</span><strong>${displayMoney(bills.paidCents)}</strong></p>`:`<p class="finance-empty-line">Nenhuma conta para ${escapeHTML(monthLabel(month))}. Cadastre aluguel, internet e outras contas para saber o que ainda falta pagar.</p>`}
  </section>`;
  const recurring=ov.recurring?.items||[];
  const recurringMarkup=`<section class="panel bank-insights-panel bank-recurring-panel">
    ${cardHeading('Assinaturas e recorrências',recurring.length?`<span class="bank-recurring-total">${displayMoney(ov.recurring?.monthlyCents||0)}<small>/mês</small><small class="recurring-due">${displayMoney(ov.recurring?.estimatedDueCents||0)} a cobrar</small></span>`:'')}
    ${recurring.length?`<div class="list-plain">${recurring.map(r=>`
      <div class="list-row">${categoryTile(r.category,{round:true})}
        <div class="row-body"><strong>${text(r.merchant)}</strong><small>${text(r.category)} · ${text(r.accountName)} · ${r.paidThisMonth?'cobrada neste mês':`próxima em ${fmtDate(r.nextDue)}`}</small></div>
        <span class="row-value">${displayMoney(r.estimatedCents)}</span>
      </div>`).join('')}</div>`:
      `<p class="finance-empty-line">Cobranças repetidas no histórico dos bancos aparecem aqui, como streaming e softwares.</p>`}
  </section>`;
  const movements=financeMovements();
  const MOVEMENT_LIMIT=12;
  const visibleMovements=state.financeShowAll?movements:movements.slice(0,MOVEMENT_LIMIT);
  const movementsMarkup=`<section class="panel finance-movements">
    ${cardHeading(state.financeCategory?`Lançamentos · ${escapeHTML(state.financeCategory)}`:'Lançamentos do mês',`<span class="tiny-note">${plural(movements.length,'lançamento','lançamentos')}</span>`)}
    ${movements.length?`<div class="list-plain transaction-list">${visibleMovements.map(financeMovementRow).join('')}</div>${movements.length>MOVEMENT_LIMIT?`<button type="button" class="list-more" data-action="finance-show-all" aria-expanded="${state.financeShowAll}">${state.financeShowAll?'Mostrar menos':`Mostrar todos os ${movements.length} lançamentos`}</button>`:''}`:empty(state.financeCategory?'Nada nesta categoria':'Nenhum lançamento neste mês',state.financeCategory?'Escolha outra categoria ou mostre todas.':'Registre uma entrada ou despesa para acompanhar seu dinheiro.','add-finance','Novo lançamento')}
  </section>`;
  const syncTimes=(bank.items||[]).map(item=>Date.parse(item.last_synced_at)).filter(Number.isFinite);
  const bankActions=`<div class="bank-hero-actions">${button(configured?'Credenciais Pluggy':'Configurar Pluggy','add-bank-credentials','settings','button outline')}${button('Adicionar conexão','add-bank-item','plus','button outline')}${configured&&connected?button('Sincronizar','sync-bank','refresh','button primary'):''}</div>`;
  const connections=bankFold('connections','Conexões bancárias',`${connected} ${connected===1?'instituição':'instituições'}`,
    `<div class="bank-items">${bank.items.map(item=>`<article class="bank-item">
      ${iconTile('bank','blue',{round:true})}
      <div class="bank-item-details"><strong>${text(item.institution||'Aguardando primeira sincronização')}</strong>
        <span class="bank-item-id" title="${escapeHTML(item.id)}">ID ${escapeHTML(item.id.slice(0,8))}… · ${item.last_synced_at?`Consulta do Kito: ${fmtTime(item.last_synced_at)}`:'Ainda não consultado'}</span>
        <small class="bank-item-id">${item.source_updated_at?`Fonte atualizada em ${fmtTime(item.source_updated_at)}`:'Atualização da fonte não informada'} · ${item.latest_transaction_on?`Movimentação mais recente: ${fmtDate(item.latest_transaction_on)}`:'Sem movimentações importadas'}</small>
        ${item.last_error?`<small class="bank-error" role="status">${text(item.last_error)}</small>`:''}</div>
      <span class="bank-connection-status ${item.last_error?'bank-status-error':item.last_synced_at?'bank-status-ok':''}">${item.last_error?'Atenção':item.last_synced_at?'Sincronizado':'Pendente'}</span>
      <button type="button" class="button outline bank-refresh-item" data-action="refresh-bank-item" data-id="${escapeHTML(item.id)}" title="Consultar os dados mais recentes disponíveis">Consultar atualização</button>
      <button type="button" class="quiet-icon" data-action="remove-bank-item" data-id="${escapeHTML(item.id)}" aria-label="Remover conexão ${escapeHTML(item.institution||item.id)}" title="Remover do aplicativo">${icon('trash',16)}</button>
    </article>`).join('')}</div>`);
  const STATEMENT_LIMIT=10;
  const {scope:monthStatement,rows:statementList}=statementRows();
  const bankMovements=bankFold('movements','Extrato dos bancos',state.bankShowAll?'Últimos 180 dias, como o banco informa':`${escapeHTML(monthLabel(month))}, como o banco informa · inclui transferências que não entram nos totais`,
    `<div class="bank-search-tools">
      <label class="searchbox bank-searchbox">${icon('search',18)}<input type="search" id="bank-search"
        placeholder="Buscar descrição, banco, categoria, valor..." aria-label="Pesquisar extratos"
        value="${escapeHTML(state.bankSearch)}" autocomplete="off"></label>
      <div class="bank-search-meta"><div class="bank-direction-filters" role="group" aria-label="Filtrar movimentações">
        ${[['all','Todas'],['income','Entradas'],['expense','Saídas']].map(([key,label])=>
          `<button type="button" class="bank-direction-filter ${state.bankDirection===key?'selected':''}"
            data-action="bank-direction" data-direction="${key}" aria-pressed="${state.bankDirection===key}">${label}</button>`).join('')}
        </div><span id="bank-result-count" role="status" aria-live="polite">${statementList.length} de ${monthStatement.length} ${monthStatement.length===1?'movimentação':'movimentações'}</span></div>
    </div>
    <div id="bank-results" class="transaction-list">${bankResultsMarkup(statementList)}</div>
    ${!state.bankShowAll&&(monthStatement.length>STATEMENT_LIMIT||bankTransactions.length>monthStatement.length)?`<button type="button" class="list-more" data-action="bank-show-all">Ver extrato completo</button>`:state.bankShowAll?`<button type="button" class="list-more" data-action="bank-show-all">Mostrar só ${escapeHTML(monthLabel(month))}</button>`:''}`);
  const pluggySteps=`<p>No <strong>Dashboard Pluggy</strong>, abra a aba <strong>Demo</strong>, conecte o <strong>MeuPluggy</strong> com sua conta e copie os <strong>itemIds</strong> em “Itens Conectados”. Adicione cada itemId aqui.</p>
      <a href="https://dashboard.pluggy.ai" target="_blank" rel="noopener noreferrer" class="bank-guide-link">Abrir Dashboard Pluggy ${icon('external',15)}</a>
      ${!window.wndBank?'<p class="help-text">Na versão web, configure PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no ambiente do servidor e reinicie-o.</p>':''}`;
  // Sem Pluggy, o caminho é o extrato; a conexão automática fica como opção avançada.
  const banksSection=!configured&&!connected?`<section class="finance-banks" aria-label="Extrato do banco">
    <div class="finance-section-heading"><div><h2>Extrato do banco</h2><p>Baixe o extrato ou a fatura no app ou site do seu banco, em OFX ou CSV, e importe aqui.</p></div></div>
    <div class="panel bank-onboarding"><p>Antes de gravar, o Kito mostra o que vai entrar. Importar o mesmo arquivo de novo não repete lançamentos.</p>
      <div class="bank-hero-actions">${button('Escolher arquivo','import-statement','download','button outline')}</div></div>
    <details class="mail-change-config mail-advanced bank-advanced" ${state.bankAdvanced?'open':''}><summary>Avançado: conectar o banco pelo Pluggy (Open Finance)</summary>${pluggySteps}${bankActions}</details>
  </section>`:`<section class="finance-banks" aria-label="Bancos conectados">
    <div class="finance-section-heading"><div><h2>Bancos</h2><p>${configured?(connected?`${connected} ${connected===1?'conexão':'conexões'} pelo Open Finance (Pluggy).${syncTimes.length?` Última importação em ${fmtTime(new Date(Math.min(...syncTimes)).toISOString())}.`:''}`:'Pluggy configurado. Adicione os itemIds das suas conexões.'):'Credenciais removidas. Configure o Pluggy de novo para atualizar as conexões.'}</p></div>
      <div class="bank-balance"><span>Saldo em conta</span><strong>${bank.balanceCents===null||bank.balanceCents===undefined?'—':displayBankMoney(bank.balanceCents)}</strong><small>${bank.balanceCents==null?'Após sincronizar todas as contas em reais':'Contas em BRL, sem cartão de crédito'}</small></div></div>
    ${bankActions}
    ${!connected?`<div class="panel bank-onboarding">${pluggySteps}</div>`:`${connections}
      ${accounts.length?`<div class="bank-account-grid">${accounts.map(a=>`<article class="panel bank-account">
        <div class="bank-account-top">${iconTile(a.type==='CREDIT'?'card':'bank',a.type==='CREDIT'?'indigo':'blue',{size:'sm'})}<span>${text(a.type==='CREDIT'?'Cartão de crédito':a.type==='BANK'?'Conta bancária':a.type||'Conta')}</span><span class="bank-account-currency">${text(a.currency)}</span></div>
        <h3>${text(a.name)}</h3><strong>${displayBankMoney(a.balance_cents,a.currency)}</strong><small>${escapeHTML(accountSubtype(a.subtype))}</small>
      </article>`).join('')}</div>`:''}
      ${bankMovements}`}
  </section>`;
  // Primeira vez: em vez de vários quadros zerados, só o que dá para fazer.
  if(!state.hub.transactions?.length&&!configured&&!connected&&!(ov.transactions||[]).length&&!bills.bills.length&&!budgets.length){
    return `${pageHeading('Finanças','Quanto entrou, quanto saiu e para onde foi o seu dinheiro.',`<div class="page-actions">${button('Novo lançamento','add-finance')}</div>`)}
    <section class="panel finance-start"><h2>Comece por aqui</h2>
      <p>Importe o extrato que você baixa no app ou site do banco (OFX ou CSV), ou registre um gasto à mão. O resumo do mês aparece assim que houver o primeiro lançamento. Antes de gravar, o Kito mostra o que vai entrar.</p>
      <div class="bank-hero-actions">${button('Importar extrato','import-statement','download','button outline')}${button('Adicionar conta a pagar','add-finance-bill','plus','button outline')}${button('Definir orçamento','add-budget','target','button outline')}</div>
      <details class="mail-change-config mail-advanced bank-advanced" ${state.bankAdvanced?'open':''}><summary>Avançado: conectar o banco pelo Pluggy (Open Finance)</summary>${pluggySteps}${bankActions}</details>
    </section>`;
  }
  return `${heading}${toolbar}${alerts.join('')}${summary}
    <div class="finance-grid">
      <div class="finance-col">${where}${budgetsMarkup}</div>
      <div class="finance-col">${trendPanel}${from}${biggest}</div>
    </div>
    ${recurring.length?`<div class="finance-grid">
      <div class="finance-col">${billsMarkup}</div>
      <div class="finance-col">${recurringMarkup}</div>
    </div>`:`<div class="finance-col finance-wide">${billsMarkup}</div>`}
    ${assistantMarkup()}
    ${movementsMarkup}
    ${banksSection}`;
}
const formatBytes = v=>`${(Number(v||0)/1024**3).toLocaleString('pt-BR',{maximumFractionDigits:1})} GB`;
const uptime = s=>{const d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return `${d?`${d}d `:''}${h}h ${m}min`;};
function pcView(){const p=state.pc;if(!p)return `${pageHeading('Meu PC','Lendo as informações do Windows…')}<div class="list-skeleton" role="status" aria-label="Carregando"><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>`;return `${pageHeading('Meu PC','Informações locais do Windows atualizadas enquanto você usa o painel.',button('Atualizar dados','refresh','refresh','button outline'))}<div class="pc-heading"><div class="pc-icon">${icon('monitor',30)}</div><div><h2>${text(p?.hostname||'Não identificado')}</h2><p>${p?.platform==='win32'?'Windows':text(p?.platform)} · ${text(p?.release)}</p></div><span class="pc-connected"><span></span>Conectado</span></div><div class="pc-stats"><section class="panel pc-stat"><div class="metric-icon">${icon('cpu',21)}</div><span>Uso da CPU</span><strong data-pc-value="detail-cpu">${p?.cpu_percent===null?'Calculando...':`${p?.cpu_percent??0}%`}</strong><progress data-pc-meter="detail-cpu" class="progress-meter" value="${p?.cpu_percent||0}" max="100" aria-label="Uso atual da CPU"></progress><small>${text(p?.cpu||'—')}</small></section><section class="panel pc-stat"><div class="metric-icon">${icon('activity',21)}</div><span>Memória RAM</span><strong data-pc-value="detail-memory">${p?.memory_percent??0}%</strong><progress data-pc-meter="detail-memory" class="progress-meter" value="${p?.memory_percent||0}" max="100" aria-label="Uso atual da RAM"></progress><small data-pc-value="detail-ram-usage">${formatBytes(p?.memory_used)} de ${formatBytes(p?.memory_total)}</small></section><section class="panel pc-stat"><div class="metric-icon">${icon('clock',21)}</div><span>Tempo ligado</span><strong class="pc-uptime" data-pc-value="detail-uptime">${uptime(p?.uptime||0)}</strong><progress class="progress-meter muted" value="100" max="100" aria-label="Indicador de tempo ligado"></progress><small>Desde a última inicialização do sistema</small></section></div><section class="panel pc-specs">${cardHeading('Detalhes do sistema')}<div class="spec-row"><span>Processador</span><strong>${text(p?.cpu)}</strong></div><div class="spec-row"><span>Processadores lógicos</span><strong>${p?.cores??'—'}</strong></div><div class="spec-row"><span>Memória total</span><strong>${formatBytes(p?.memory_total)}</strong></div><div class="spec-row"><span>Última atualização</span><strong data-pc-value="detail-updated">${fmtTime(p?.updated_at)}</strong></div></section>`;}
function shortcutsView(){const links=state.hub.shortcuts;return `${pageHeading('Atalhos','Seus links mais usados, reunidos num só lugar.',button('Adicionar atalho','add-shortcut'))}<div class="shortcut-grid">${links.length?links.map(s=>`<article class="shortcut-card"><div class="shortcut-symbol">${icon('link',24)}</div><div><h2>${text(s.label)}</h2><p>${text(new URL(s.url).hostname)}</p></div><div class="shortcut-actions"><a href="${escapeHTML(s.url)}" class="button outline" target="_blank" rel="noopener noreferrer">Abrir ${icon('external',15)}</a><button class="quiet-icon" data-action="delete-shortcut" data-id="${s.id}" aria-label="Excluir atalho ${escapeHTML(s.label)}">${icon('trash',17)}</button></div></article>`).join(''):`<div class="panel">${empty('Nenhum atalho ainda','Adicione os sites e ferramentas que usa com frequência.','add-shortcut','Criar atalho')}</div>`}</div>`;}
const PROVIDER_NAMES={google:'Google',github:'GitHub'};
const BRAND_ICONS={
  google:'<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  github:'<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>'
};
const providerButtons=()=>['google','github'].map(id=>`<button type="button" class="brand-button ${id}" data-provider="${id}" data-action="cloud-signin" data-value="${id}">${BRAND_ICONS[id]}<span>Continuar com o ${PROVIDER_NAMES[id]}</span></button>`).join('');
const cloudMessage=error=>String(error.message||'').replace(/^Error invoking remote method '[^']+': (Error: )?/,'');

// Tela de entrada da primeira abertura. Fica num <dialog> próprio, fora do render() da página.
let loginGate=null;
function drawLoginGate(){
  if(!loginGate)return;
  const waiting=state.cloudBusy;
  loginGate.innerHTML=`<div class="gate-bar"><button type="button" data-gate="minimize" aria-label="Minimizar">&#8211;</button><button type="button" data-gate="close" aria-label="Fechar">&#10005;</button></div><div class="gate-card"><div class="gate-mark" aria-hidden="true"><img src="/kito-mark.png" alt=""></div>
    <h1 id="gate-title" tabindex="-1" autofocus>Entre no Kito</h1>
    <p>${waiting?`Termine o login do ${PROVIDER_NAMES[waiting]} no navegador e volte para cá.`:'Com uma conta, você recupera seus dados em outro computador. Ela é opcional e o Kito não vê a sua senha.'}</p>
    <div class="gate-buttons">${waiting?'<button type="button" class="button outline" data-gate="cancel">Cancelar</button>':providerButtons()}</div>
    <p class="gate-error" role="alert" ${loginGate.dataset.error?'':'hidden'}>${escapeHTML(loginGate.dataset.error||'')}</p>
    <button type="button" class="button outline gate-skip-main" data-gate="skip">Continuar sem conta</button>
    <p class="gate-legal">Ao continuar, você aceita os <a href="https://github.com/wnd-studio/Kito/blob/main/docs/TERMOS.md" target="_blank" rel="noopener">termos</a> e a <a href="https://github.com/wnd-studio/Kito/blob/main/docs/PRIVACIDADE.md" target="_blank" rel="noopener">política de privacidade</a>.</p></div>`;
}
function closeLoginGate(){
  if(!loginGate)return;
  const after=loginGate.after;loginGate.close();loginGate.remove();loginGate=null;after?.();
}
// Senha da cópia: criar (conta sem cópia protegida) ou digitar (computador novo).
function openPassphraseGate(mode,after){
  const gate=document.createElement('dialog');
  gate.className='login-gate';gate.setAttribute('aria-labelledby','pass-title');
  const create=mode==='create';
  const input=(name,label)=>`<label class="form-field"><span>${label}</span><input type="password" name="${name}" required minlength="8" maxlength="200" autocomplete="${create?'new-password':'current-password'}"></label>`;
  gate.innerHTML=`<form class="gate-card" novalidate><div class="gate-mark" aria-hidden="true"><img src="/kito-mark.png" alt=""></div>
    <h1 id="pass-title">${create?'Proteja a sua cópia':'Senha da cópia'}</h1>
    <p>${create?'Seus dados sobem para a conta cifrados com esta senha. Ninguém mais consegue ler. Se você esquecer a senha, a cópia da conta não pode ser recuperada.':'Digite a senha que você criou para trazer os dados da sua conta.'}</p>
    ${input('passphrase',create?'Crie uma senha (8 caracteres ou mais)':'Senha')}${create?input('again','Repita a senha'):''}
    <p class="gate-error" role="alert" hidden></p>
    <button type="submit" class="button primary">${create?'Salvar com esta senha':'Trazer meus dados'}</button>
    ${create?'':'<button type="button" class="gate-skip" data-pass="reset">Esqueci a senha</button>'}
    <button type="button" class="gate-skip" data-pass="later">Agora não</button></form>`;
  const form=gate.querySelector('form'),error=gate.querySelector('.gate-error');
  const fail=message=>{error.textContent=message;error.hidden=false;};
  const close=()=>{gate.close();gate.remove();after?.();};
  gate.addEventListener('cancel',event=>{event.preventDefault();close();});
  gate.addEventListener('click',async event=>{
    const button=event.target.closest('button[data-pass]');if(!button)return;
    event.stopPropagation();
    if(button.dataset.pass==='later')return close();
    if(!await confirmKito('Apagar a cópia guardada na conta? Não dá para desfazer. Os dados deste computador continuam aqui.'))return;
    try{state.cloudBackup=await window.wndCloud.backupReset();gate.close();gate.remove();openPassphraseGate('create',after);}
    catch(reason){fail(cloudMessage(reason));}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();event.stopPropagation();
    const {passphrase,again}=Object.fromEntries(new FormData(form).entries());
    if(passphrase.length<8)return fail('Use pelo menos 8 caracteres.');
    if(create&&passphrase!==again)return fail('As duas senhas não são iguais.');
    const submit=form.querySelector('[type=submit]');submit.disabled=true;error.hidden=true;
    try{
      state.cloudBackup=await window.wndCloud.backupPassphrase(passphrase);
      if(state.cloudBackup.restored)return reloadRestored();
      close();render();
      toast(state.cloudBackup.error||(state.cloudBackup.conflict?'Escolha a cópia em Configurações, em Conta e celular.':'Sua cópia está protegida.'),state.cloudBackup.error?'error':'success');
    }catch(reason){submit.disabled=false;fail(cloudMessage(reason));}
  });
  document.body.appendChild(gate);
  gate.showModal();
  gate.querySelector('input').focus();
}
async function openLoginGate(after){
  if(!window.wndCloud)return after?.();
  try{state.cloud=await window.wndCloud.status();}catch{return after?.();}
  if(state.cloud?.user||state.cloud?.skipped)return after?.();
  loginGate=document.createElement('dialog');
  loginGate.className='login-gate';loginGate.after=after;loginGate.setAttribute('aria-labelledby','gate-title');
  loginGate.addEventListener('cancel',event=>event.preventDefault());
  loginGate.addEventListener('click',async event=>{
    const button=event.target.closest('button');if(!button)return;
    event.stopPropagation();
    if(button.dataset.gate==='minimize'||button.dataset.gate==='close')return window.wndWindow?.[button.dataset.gate]();
    if(button.dataset.gate==='skip'){window.wndCloud.skip().catch(()=>{});if(state.cloudBusy){state.cloudBusy=null;window.wndCloud.cancel().catch(()=>{});}return closeLoginGate();}
    if(button.dataset.gate==='cancel'){state.cloudBusy=null;await window.wndCloud.cancel();return drawLoginGate();}
    const provider=button.dataset.provider;if(!provider)return;
    state.cloudBusy=provider;loginGate.dataset.error='';drawLoginGate();
    try{
      const result=await window.wndCloud.signIn(provider);state.cloudBusy=null;await afterSignIn(result);
      // A senha da cópia vem antes da entrevista: num computador novo, os dados voltam primeiro.
      const mode=result.backup?.locked,next=loginGate?.after;
      if(mode&&loginGate)loginGate.after=()=>openPassphraseGate(mode,next);
      closeLoginGate();render();
    }
    catch(error){
      if(state.cloudBusy!==provider||!loginGate)return;
      state.cloudBusy=null;loginGate.dataset.error=cloudMessage(error);drawLoginGate();
    }
  });
  document.body.appendChild(loginGate);
  drawLoginGate();
  loginGate.showModal();
}
const backupDate=value=>new Date(value).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const countLabel=(n,one,many)=>`${n} ${n===1?one:many}`;
function backupRow(){
  const backup=state.cloudBackup;
  if(!backup?.signedIn)return '<div class="settings-row"><span><strong>Cópia na conta</strong><small>Verificando…</small></span></div>';
  if(backup.locked)return `<div class="settings-row"><span><strong>Cópia na conta pausada</strong><small>${backup.locked==='create'?'Crie a senha da cópia. Nada sobe para a conta sem ela.':'Digite a senha da cópia para salvar e trazer os dados.'}</small></span><button type="button" class="button outline" data-action="cloud-passphrase">${backup.locked==='create'?'Criar senha':'Digitar senha'}</button></div>`;
  if(backup.conflict)return `<div class="settings-row"><span><strong>Escolha qual cópia vale</strong><small>A conta já tem dados${backup.conflict.device?` salvos por ${escapeHTML(backup.conflict.device)}`:''}${backup.conflict.at?` em ${backupDate(backup.conflict.at)}`:''}, diferentes dos deste computador. Nada foi alterado.</small></span><span class="cloud-buttons"><button type="button" class="button primary" data-action="cloud-backup" data-value="cloud">Usar a cópia da conta</button><button type="button" class="button outline" data-action="cloud-backup" data-value="local">Manter os dados deste PC</button></span></div>`;
  const total=backup.counts;
  const skipped=backup.skippedFiles?` ${countLabel(backup.skippedFiles,'currículo ficou','currículos ficaram')} de fora por passar do limite de 5 MB por arquivo ou 15 MB no total.`:'';
  const summary=total?` · ${countLabel(total.accounts,'conta de banco','contas de banco')}, ${countLabel(total.transactions,'lançamento','lançamentos')}, ${countLabel(total.jobs,'vaga','vagas')}, ${countLabel(total.resumes||0,'currículo','currículos')}`:'';
  const text=backup.error?escapeHTML(backup.error):backup.at?`Última cópia: ${backupDate(backup.at)}${summary}`:'Ainda sem cópia.';
  return `<div class="settings-row"><span><strong>Cópia na conta</strong><small>${text}</small><small>Vai tudo, cifrado com a sua senha da cópia: dados, currículos, chaves do Pluggy, da IA e do Gmail e os ajustes.${skipped}</small></span><button type="button" class="button outline" data-action="cloud-backup">Salvar agora</button></div>`;
}
async function refreshBackup(){
  if(!window.wndCloud?.backupStatus)return;
  const backup=await window.wndCloud.backupStatus().catch(()=>null);
  if(JSON.stringify(backup)===JSON.stringify(state.cloudBackup))return;
  state.cloudBackup=backup;if(state.view==='settings')render();
}
// Recarrega para o tema e os outros ajustes que voltaram valerem na hora.
function reloadRestored(){sessionStorage.setItem('kito.restored','1');location.reload();}
if(sessionStorage.getItem('kito.restored')){sessionStorage.removeItem('kito.restored');setTimeout(()=>toast('Tudo voltou da sua conta.'),1500);}
// Depois de entrar: num computador novo, os dados da conta já voltaram.
async function afterSignIn(result){
  state.cloud=result;state.cloudBackup=result.backup||null;
  // Sempre relê: a cópia pode ter voltado no ciclo automático, antes desta resposta.
  await load({forceRender:true});
  if(result.backup?.restored)return reloadRestored();
  else if(!result.backup?.locked)toast(result.backup?.conflict?'Você entrou. Escolha a cópia em Conta e celular.':'Você entrou na sua conta.');
}
function cloudPanel(){
  if(!window.wndCloud)return '<p class="panel-description">O login com Google ou GitHub funciona no aplicativo para Windows.</p>';
  const user=state.cloud?.user;
  if(user)return `<div class="settings-list"><div class="settings-row"><span><strong>${escapeHTML(user.name||user.email)}</strong><small>${escapeHTML(user.email)} · entrou com ${escapeHTML(PROVIDER_NAMES[user.provider]||user.provider)}</small></span><button type="button" class="button subtle" data-action="cloud-signout">Sair</button></div>${backupRow()}<div class="settings-row"><span><strong>Excluir a conta</strong><small>Apaga a conta e a cópia na nuvem. Os dados deste computador ficam.</small></span><button type="button" class="button danger-text" data-action="cloud-delete-account">Excluir</button></div></div>`;
  if(state.cloudBusy)return `<div class="settings-list"><div class="settings-row"><span><strong>Termine o login no navegador</strong><small>Abrimos a página do ${escapeHTML(PROVIDER_NAMES[state.cloudBusy])}. Depois volte para o Kito.</small></span><button type="button" class="button subtle" data-action="cloud-cancel">Cancelar</button></div></div>`;
  return `<p class="panel-description">Guarda tudo cifrado na sua conta, para recuperar em outro computador.</p>
    <div class="settings-list"><div class="settings-row"><span><strong>Entrar no Kito</strong><small>Abre o seu navegador. O Kito não vê a sua senha.</small></span><span class="cloud-buttons">${providerButtons()}</span></div></div>`;
}
function syncPanel(){
  const sync=state.sync||{};
  if(!sync.account)return `<p class="panel-description">Uma conta local, separada da cópia acima, para o celular trocar dados com este computador.</p>
    <div class="settings-list"><div class="settings-row"><span><strong>Criar conta do Kito</strong><small>E-mail e senha ficam só neste computador.</small></span><button type="button" class="button outline" data-action="add-sync-account">Criar conta</button></div></div>`;
  const addresses=(sync.addresses||[]).map(ip=>`${ip}:${sync.port}`);
  const n=sync.account.devices;
  return `<p class="panel-description">Conta ativa: <strong>${escapeHTML(sync.account.email)}</strong>. ${n} celular${n===1?'':'es'} conectado${n===1?'':'s'}.</p>
    <div class="settings-list"><div class="settings-row"><span><strong>Endereço para o celular</strong><small>${sync.listening?(addresses.length?`No app do celular, informe: <b>${escapeHTML(addresses.join(' ou '))}</b>. O celular e o computador precisam estar no mesmo Wi-Fi e o Kito aberto.`:'Conecte este computador a uma rede.'):'A sincronização não conseguiu abrir. Reinicie o Kito e permita o acesso na rede privada do Windows.'}</small></span></div>
    <div class="settings-row"><span><strong>Trocar senha ou remover conta</strong><small>Trocar a senha desconecta todos os celulares.</small></span><span><button type="button" class="button outline" data-action="add-sync-account">Trocar senha</button> <button type="button" class="button subtle" data-action="remove-sync-account">Remover conta</button></span></div></div>`;
}
const SETTINGS_SECTIONS=[['geral','Geral','settings','gray'],['conta','Conta e celular','cloud','blue'],['vagas','Vagas','briefcase','indigo'],['sobre','Sobre','sparkle','gray']];
const settingsPanel=(title,body,extra='')=>`<section class="panel settings-panel ${extra}">${cardHeading(title)}${body}</section>`;
function settingsBody(section){
  const modules=state.hub.modules;
  const startup=state.startup;
  const startupSupported=Boolean(startup?.supported);
  const prefs=state.hub.job_preferences;
  const automation=state.hub.automation||{daily_search:true,search_time:'07:00',routine_reminders:true};
  if(section==='conta')return `${settingsPanel('Cópia na sua conta',cloudPanel(),'cloud-panel')}${settingsPanel('Celular na mesma rede Wi-Fi',syncPanel(),'sync-panel')}`;
  if(section==='vagas')return `${settingsPanel('Busca automática',`<div class="settings-list">
      <label class="settings-row"><span><strong>Buscar vagas todo dia</strong><small>${escapeHTML(automation.daily_search?lastSearchText(automation.last_search)||'A primeira busca acontece no próximo horário.':'Desligado. Use o botão Buscar vagas quando quiser.')}</small></span><input type="checkbox" class="switch-input" data-action="toggle-automation" data-key="daily_search" ${automation.daily_search?'checked':''}><span class="switch-ui" aria-hidden="true"></span></label>
      <label class="settings-row settings-row-nested" ${automation.daily_search?'':'hidden'}><span><strong>Horário da busca</strong></span><input type="time" class="settings-time" data-action="automation-time" value="${escapeHTML(automation.search_time)}" required></label>
      <label class="settings-row"><span><strong>Lembrete de cobrança</strong><small>Aviso após 7 dias sem resposta.</small></span><input type="checkbox" class="switch-input" data-action="toggle-automation" data-key="follow_up_reminders" ${automation.follow_up_reminders!==false?'checked':''}><span class="switch-ui" aria-hidden="true"></span></label>
    </div>
    <p class="panel-description automation-footnote">${state.mailStatus?.connected?'Candidaturas aprovadas saem pelo Gmail e as respostas são verificadas sozinhas. ':''}Nenhuma candidatura é enviada sem sua aprovação.</p>`,'automation-panel')}
  ${settingsPanel('O que procurar',`
    <form data-form="job-preferences" class="job-preferences-form">
      <div class="job-preferences-grid">
        <label class="form-field"><span>Áreas e palavras-chave</span><textarea name="keywords" rows="2" maxlength="750" placeholder="Ex.: design, desenvolvimento, marketing">${escapeHTML(prefs.keywords)}</textarea><small>Separe os termos por vírgula; o primeiro é sua área principal. Deixe vazio para considerar qualquer área.</small></label>
        <label class="form-field"><span>Termos a evitar</span><textarea name="excluded_terms" rows="2" maxlength="750" placeholder="Ex.: vendas, atendimento">${escapeHTML(prefs.excluded_terms)}</textarea><small>Vagas com esses termos serão ignoradas.</small></label>
        <label class="form-field"><span>Cidades ou regiões aceitas</span><input type="text" name="localities" maxlength="750" value="${escapeHTML(prefs.localities)}" placeholder="Ex.: Recife, Pernambuco"><small>Deixe vazio para aceitar oportunidades de qualquer região.</small></label>
      </div>
      <div class="job-preferences-toggles">
        <label><input type="checkbox" name="remote_only" ${prefs.remote_only?'checked':''}><span>Somente vagas remotas</span></label>
        <label><input type="checkbox" name="exclude_senior" ${prefs.exclude_senior?'checked':''}><span>Ignorar cargos seniores e de liderança</span></label>
        <label><input type="checkbox" name="exclude_unpaid" ${prefs.exclude_unpaid?'checked':''}><span>Ignorar oportunidades sem remuneração</span></label>
      </div>
<details class="settings-more" data-section="fontes" ${state.openDetails.has('fontes')?'open':''}><summary>Onde buscar</summary><div class="settings-more-body">
      <fieldset class="job-sources-field"><legend>Onde buscar</legend><p>O Kito abre cada anúncio para confirmar que a vaga existe antes de salvar.</p>
        <div class="job-source-options">${JOB_SOURCES.map(([id,label,detail])=>`<label class="job-source-option"><input type="checkbox" name="source_${id}" ${(Array.isArray(prefs.sources)?prefs.sources:JOB_SOURCES.map(s=>s[0])).includes(id)?'checked':''}><span><strong>${label}</strong><small>${detail}</small></span></label>`).join('')}</div>
      </fieldset>
      </div></details>
<details class="settings-more" data-section="apresentacao" ${state.openDetails.has('apresentacao')?'open':''}><summary>Texto da apresentação</summary><div class="settings-more-body">
      <div class="job-preferences-grid">
        <label class="form-field job-preferences-wide"><span>Resumo do seu perfil (opcional)</span><textarea name="profile_summary" rows="3" maxlength="1200" placeholder="Ex.: Sou designer com 3 anos de experiência em motion e edição de vídeo.">${escapeHTML(prefs.profile_summary||'')}</textarea><small>Usado no texto de apresentação. Revise antes de aprovar cada candidatura.</small></label>
        <label class="form-field job-preferences-wide"><span>Resumo em inglês (opcional)</span><textarea name="profile_summary_en" rows="3" maxlength="1200" placeholder="Ex.: I'm a motion designer with 3 years of experience creating videos for social media.">${escapeHTML(prefs.profile_summary_en||'')}</textarea><small>Vagas anunciadas em inglês recebem a apresentação em inglês com este resumo. Sem ele, o texto traz um lembrete para você completar.</small></label>
        <label class="form-field"><span>Link do portfólio (opcional)</span><input type="url" name="portfolio_url" maxlength="300" value="${escapeHTML(prefs.portfolio_url||'')}" placeholder="https://"><small>Entra na apresentação gerada para cada vaga.</small></label>
      </div>
      </div></details>
<details class="settings-more" data-section="ajustes" ${state.openDetails.has('ajustes')?'open':''}><summary>Ajustes finos</summary><div class="settings-more-body">
      <div class="job-preferences-grid">
        <label class="form-field"><span>Pontuação mínima</span><input type="number" name="min_score" min="0" max="100" step="1" required value="${prefs.min_score}"><small>Entre 0 e 100. Um valor menor permite mais resultados.</small></label>
        <label class="form-field"><span>Regiões aceitas em vagas remotas</span><input type="text" name="remote_eligibility" maxlength="750" value="${escapeHTML(prefs.remote_eligibility??DEFAULT_REMOTE_ELIGIBILITY)}"><small>Termos que o anúncio precisa citar para aceitar candidatos de onde você está.</small></label>
      </div>
      </div></details>
      <div class="job-preferences-footer"><span>Valem a partir da próxima busca.</span><button type="submit" class="button primary">${icon('check',16)} Salvar preferências</button></div>
    </form>
  `,'job-preferences-panel')}`;
  if(section==='sobre')return settingsPanel('Sobre o Kito',`<div class="spec-row"><span>Versão</span><strong>${escapeHTML(state.updates?.currentVersion||'—')}</strong></div><div class="spec-row"><span>Seus dados</span><strong>${state.cloud?.user?'Neste computador, com cópia na sua conta':'Neste computador'}</strong></div>`+`<div class="update-settings"><button type="button" class="button outline" data-action="check-updates" ${state.updateChecking?'disabled':''}>${icon('refresh',16)} ${state.updateChecking?'Verificando...':'Verificar atualizações'}</button><small>${state.updates?.updateAvailable?'Uma nova versão está disponível.':state.updateError|| (state.updates?'Você está usando a versão mais recente.':'Aguardando verificação.')}</small></div>`+(window.wndWindow?.reportProblem?`<div class="settings-list"><div class="settings-row"><span><strong>Relatar um problema</strong><small>Abre uma página pública no GitHub com a versão preenchida.</small></span><button type="button" class="button outline" data-action="report-problem">${icon('external',16)} Relatar</button></div><div class="settings-row"><span><strong>Registro de erros</strong><small>Arquivo neste computador, para anexar se quiser.</small></span><button type="button" class="button subtle" data-action="show-error-log">Mostrar arquivo</button></div></div>`:'')+`<p class="help-text"><a href="https://github.com/wnd-studio/Kito/blob/main/docs/PRIVACIDADE.md" target="_blank" rel="noopener">Política de privacidade</a> · <a href="https://github.com/wnd-studio/Kito/blob/main/docs/TERMOS.md" target="_blank" rel="noopener">Termos de uso</a></p>`,'settings-about');
  return `${settingsPanel('Aparência',`
    <div class="theme-options" role="group" aria-label="Aparência do aplicativo">${Object.entries(themes).map(([key, theme])=>`<button type="button" class="theme-option ${activeTheme===key?'is-active':''}" data-action="set-theme" data-theme="${key}" aria-pressed="${activeTheme===key}"><span class="theme-preview theme-preview-${key}" aria-hidden="true"><span></span><span></span><span></span></span><strong>${theme.label}</strong></button>`).join('')}</div>
    <div class="accent-row"><span><strong>Cor de destaque</strong></span><div class="accent-options" role="group" aria-label="Cor de destaque">${Object.entries(accents).map(([key,label])=>`<button type="button" class="accent-swatch" data-action="set-accent" data-accent="${key}" aria-pressed="${activeAccent===key}" aria-label="${label}" title="${label}"></button>`).join('')}</div></div>`,'appearance-settings')}
  ${settingsPanel('Windows e avisos',`<div class="settings-list">
      <label class="settings-row"><span><strong>Iniciar com o Windows</strong><small>${startupSupported?'Mantém a busca e os avisos funcionando sem abrir a janela.':'Disponível no aplicativo instalado.'}</small></span><input type="checkbox" class="switch-input" data-action="toggle-startup" ${startup?.enabled?'checked':''} ${startupSupported?'':'disabled'}><span class="switch-ui" aria-hidden="true"></span></label>
      <label class="settings-row"><span><strong>Lembretes da rotina</strong><small>Na hora de cada atividade ainda não marcada.</small></span><input type="checkbox" class="switch-input" data-action="toggle-automation" data-key="routine_reminders" ${automation.routine_reminders?'checked':''}><span class="switch-ui" aria-hidden="true"></span></label>
    </div>${state.startupError?`<p class="panel-description" role="alert">${text(state.startupError)}</p>`:''}`)}
  ${settingsPanel('Módulos no menu',`<div class="settings-list">${Object.entries(moduleLabels).map(([key,label])=>`<label class="settings-row"><span><strong>${label}</strong></span><input type="checkbox" class="switch-input" data-action="toggle-module" data-module-name="${key}" ${modules[key]?'checked':''}><span class="switch-ui" aria-hidden="true"></span></label>`).join('')}</div>`)}
  ${settingsPanel('Entrevista inicial',`<div class="settings-list"><div class="settings-row"><span><strong>Responder de novo</strong><small>Atualiza áreas, cidade e rotina sem duplicar.</small></span><button type="button" class="button outline" data-action="restart-onboarding">${icon('refresh',16)} Refazer a entrevista</button></div></div>`)}`;
}
function settingsView(){
  const current=state.settingsSection;
  const pendingAccount=Boolean(state.cloud?.user&&(state.cloudBackup?.conflict||state.cloudBackup?.locked));
  return `${pageHeading('Configurações','Escolha um assunto.')}
  <div class="settings-layout">
    <nav class="settings-nav" aria-label="Seções das configurações">${SETTINGS_SECTIONS.map(([key,label,glyph,tone])=>`<button type="button" class="settings-nav-item ${current===key?'is-active':''}" data-action="settings-section" data-value="${key}" ${current===key?'aria-current="page"':''}>${iconTile(glyph,tone,{size:'sm'})}<span>${label}</span>${key==='conta'&&pendingAccount?'<span class="settings-nav-dot" role="img" aria-label="Precisa da sua atenção"></span>':''}</button>`).join('')}</nav>
    <div class="settings-content">${settingsBody(current)}</div>
  </div>`;
}

function spacesView(){
  const spaces=state.hub.spaces;
  return `${pageHeading('Espaços','Crie áreas de trabalho para organizar qualquer assunto.',button('Novo espaço','add-space'))}
  <div class="spaces-grid">${spaces.map(s=>`<a class="space-card" href="#space-${s.id}" data-view="space-${s.id}"><div class="space-card-icon">${icon('folder',22)}</div><div><h2>${text(s.title)}</h2><p>${text(s.description||'Seu espaço personalizado')}</p></div><div class="space-card-bottom"><span>${s.items.length} ${s.items.length===1?'bloco':'blocos'}</span><span>${icon('arrow',18)}</span></div></a>`).join('')}
  <button class="space-card space-card-create" data-action="add-space"><span class="space-card-icon">${icon('plus',22)}</span><strong>${spaces.length?'Criar outro espaço':'Criar primeiro espaço'}</strong><span>Notas, checklists e links para o que você precisar.</span></button></div>`;
}
function spaceView(s){
  const stats=s.items.filter(i=>i.kind==='check'),done=stats.filter(i=>i.done).length;
  const itemMarkup=i=>`<article class="space-block ${i.kind==='check'&&i.done?'completed':''}"><div class="space-block-top"><span class="block-kind">${icon(i.kind==='link'?'link':i.kind==='check'?'check':'inbox',15)}${{note:'NOTA',check:'CHECKLIST',link:'LINK'}[i.kind]}</span><button class="quiet-icon" data-action="delete-space-item" data-id="${i.id}" data-space="${s.id}" aria-label="Excluir bloco ${escapeHTML(i.title)}">${icon('trash',16)}</button></div>
  ${i.kind==='check'?`<label class="space-checkbox"><input class="custom-check" type="checkbox" data-action="toggle-space-item" data-id="${i.id}" data-space="${s.id}" ${i.done?'checked':''}><strong>${text(i.title)}</strong></label>`:`<h2>${text(i.title)}</h2>`}
  ${i.content?`<p>${text(i.content)}</p>`:''}
  ${i.kind==='link'?`<a class="space-external" target="_blank" rel="noopener noreferrer" href="${escapeHTML(i.url)}">Abrir link ${icon('external',15)}</a>`:''}</article>`;
  return `<div class="space-back"><a href="#spaces" data-view="spaces">${icon('arrow',15)} Todos os espaços</a></div>${pageHeading(text(s.title),text(s.description||'Um espaço para organizar suas ideias.'),button('Adicionar bloco','add-space-item'))}
  <section class="space-toolbar"><span>${s.items.length} blocos</span>${stats.length?`<span>${done} de ${stats.length} itens concluídos</span>`:''}<div class="space-toolbar-actions"><button data-action="edit-space" class="button outline">${icon('settings',16)} Editar</button><button data-action="delete-space" class="button danger-text">${icon('trash',15)} Excluir</button></div></section>
  <div class="space-block-grid">${s.items.map(itemMarkup).join('')}</div>
  ${!s.items.length?empty('Comece pelo primeiro bloco','Adicione uma nota, checklist ou link.','add-space-item','Adicionar bloco'):`<button class="space-add-bottom" data-action="add-space-item">${icon('plus',18)} Adicionar outro bloco</button>`}`;
}

let toastTimer;
function toast(message,type='success',undo=null) {
  const el=$('#toast');
  el.replaceChildren(document.createTextNode(message));
  if (undo) {
    const action=document.createElement('button');
    action.type='button';
    action.className='toast-action';
    action.textContent=undo.label;
    action.addEventListener('click',()=>{clearTimeout(toastTimer);el.classList.remove('visible');undo.onClick();},{once:true});
    el.append(action);
  }
  el.dataset.type=type;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>el.classList.remove('visible'),undo?6500:4500);
}
let focusBeforeDialog=null;
function closeDialog(){if(dialogBackdrop.hidden)return;dialogBackdrop.hidden=true;document.body.classList.remove('dialog-open');$('#dialog-body').innerHTML='';if(focusBeforeDialog?.isConnected)focusBeforeDialog.focus();focusBeforeDialog=null;}
function openDialog(title,subtitle,html){focusBeforeDialog=document.activeElement;$('#dialog-title').textContent=title;$('#dialog-label').textContent=subtitle;$('#dialog-body').innerHTML=html;dialogBackdrop.hidden=false;document.body.classList.add('dialog-open');($('#dialog-body').querySelector('input:not([type=hidden]),textarea,button')||$('#close-dialog')).focus();window.kitoMotion?.carry($('#dialog-title'));window.kitoMotion?.grow($('#dialog'));}
window.kitoMotion?.flingToClose($('#dialog'),$('.dialog-header'),closeDialog);
let cancelledAt=0;
// Com `choices` ({accept, other}), oferece duas ações e resolve true, 'other' ou false.
function confirmKito(message, choices) {
  return new Promise(resolve => {
    const previousFocus=document.activeElement;
    const backdrop=document.createElement('div');
    backdrop.className='kito-confirm-backdrop';
    backdrop.innerHTML=`<section class="kito-confirm" role="alertdialog" aria-modal="true" aria-labelledby="kito-confirm-title" aria-describedby="kito-confirm-message">
      <span class="dialog-label">KITO · CONFIRMAÇÃO</span>
      <h2 id="kito-confirm-title">Confirmar ação</h2>
      <p id="kito-confirm-message"></p>
      <div class="kito-confirm-actions${choices?' stacked':''}">${choices
        ?`<button type="button" class="button primary" data-confirm="accept">${choices.accept}</button><button type="button" class="button outline" data-confirm="other">${choices.other}</button><button type="button" class="button subtle" data-confirm="cancel">Cancelar</button>`
        :'<button type="button" class="button outline" data-confirm="cancel">Cancelar</button><button type="button" class="button primary" data-confirm="accept">Confirmar</button>'}</div>
    </section>`;
    backdrop.querySelector('#kito-confirm-message').textContent=message;
    ([...document.querySelectorAll('dialog:modal')].pop()||document.body).append(backdrop);
    window.kitoMotion?.grow(backdrop.querySelector('.kito-confirm'));
    const buttons=[...backdrop.querySelectorAll('button')];
    const finish=confirmed=>{
      backdrop.removeEventListener('keydown',onKeydown);
      backdrop.remove();
      if(!confirmed)cancelledAt=performance.now();
      if(previousFocus?.isConnected)previousFocus.focus();
      resolve(confirmed);
    };
    const onKeydown=event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(false);}
      if(event.key==='Tab'){
        const first=buttons[0],last=buttons.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    backdrop.addEventListener('keydown',onKeydown);
    backdrop.addEventListener('click',event=>{
      if(event.target===backdrop)finish(false);
      else if(event.target.closest('[data-confirm]')){
        const answer=event.target.closest('[data-confirm]').dataset.confirm;
        finish(answer==='other'?'other':answer==='accept');
      }
    });
    (choices?backdrop.querySelector('[data-confirm="cancel"]'):buttons[0]).focus();
  });
}
const field = (label,name,placeholder='',type='text',required=false,attrs='')=>`<label class="form-field"><span>${label}</span><input name="${name}" type="${type}" placeholder="${placeholder}" ${required?'required':''} ${attrs}></label>`;
const formActions = (label) => `<div class="form-actions"><button type="button" class="button outline" data-action="close-dialog">Cancelar</button><button type="submit" class="button primary">${icon('check',16)}${label}</button></div>`;
// Extrato: escolher o arquivo, conferir a prévia e só então gravar.
let statementContent='';
function chooseStatement(){
  const input=document.createElement('input');
  input.type='file';input.accept='.ofx,.csv,.txt';input.id='statement-file';input.hidden=true;
  document.querySelector('#statement-file')?.remove();document.body.append(input);
  input.addEventListener('change',async()=>{
    const file=input.files[0];input.remove();
    if(!file)return;
    if(file.size>2*1024*1024)return toast('Arquivo grande demais. Exporte um período menor.','error');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
    statementContent=btoa(binary);
    try{showStatementPreview(await api('/api/finance/statement',{content:statementContent}),file.name);}
    catch(error){statementContent='';toast(error.message,'error');}
  });
  input.click();
}
function showStatementPreview(p,name){
  const left=[p.future?`${plural(p.future,'com data futura ficou de fora','com data futura ficaram de fora')}`:'',p.duplicates?`${plural(p.duplicates,'já estava no Kito','já estavam no Kito')}`:'',p.own?`${plural(p.own,'pagamento de fatura ou transferência sua ficou de fora','pagamentos de fatura ou transferências suas ficaram de fora')}`:''].filter(Boolean).join('. ');
  openDialog('Importar extrato',name,`<div class="statement-preview">
    ${p.fresh?`<p><strong>${plural(p.fresh,'lançamento novo','lançamentos novos')}</strong> de ${fmtDate(p.from)} a ${fmtDate(p.to)}. Entradas ${money(p.incomeCents)}, saídas ${money(p.expenseCents)}.</p>`:'<p><strong>Nada novo para importar.</strong></p>'}
    ${left?`<p class="help-text">${left}.</p>`:''}
    ${p.similar?`<label class="statement-invert"><input type="checkbox" class="custom-check" data-action="statement-similar" data-name="${escapeHTML(name)}" data-invert="${p.invert}" ${p.skipSimilar?'checked':''}> <span>Pular ${plural(p.similar,'lançamento que parece repetir um que já existe','lançamentos que parecem repetir outros que já existem')} (mesmo dia e valor)</span></label>`:''}
    <div class="list-plain">${p.sample.map(row=>`<div class="list-row"><div class="row-body"><strong>${text(row.description)}</strong><small>${escapeHTML(fmtDate(row.occurred_on))} · ${text(row.category)}</small></div><span class="row-value ${row.type==='income'?'income-value':''}">${row.type==='income'?'+':'−'} ${money(row.amount_cents)}</span></div>`).join('')}</div>
    ${p.fresh>p.sample.length?`<p class="help-text">E mais ${p.fresh-p.sample.length}.</p>`:''}
    <label class="statement-invert"><input type="checkbox" class="custom-check" data-action="statement-invert" data-name="${escapeHTML(name)}" ${p.invert?'checked':''}> <span>Entradas e saídas trocadas (comum em fatura de cartão)</span></label>
    <div class="form-actions"><button type="button" class="button outline" data-action="close-dialog">Cancelar</button>${p.fresh?`<button type="button" class="button primary" data-action="statement-confirm" data-invert="${p.invert}" data-skip="${p.skipSimilar}" data-month="${p.to.slice(0,7)}">Importar ${p.fresh}</button>`:''}</div></div>`);
}
function showStatementDone(result){
  openDialog('Extrato importado','Finanças',`<p>${plural(result.fresh,'lançamento foi gravado','lançamentos foram gravados')}. Confira as categorias e edite o que precisar.</p>
    <div class="form-actions"><button type="button" class="button outline" data-action="statement-undo" data-batch="${escapeHTML(result.batch)}">Desfazer importação</button><button type="button" class="button primary" data-action="close-dialog">Concluir</button></div>`);
}
function addDialog(kind, data=null){
  let title='',content='';
  if(kind==='job'){
    title='Adicionar vaga';
    content=`${field('Cargo','title','Ex.: Designer de produto','text',true,'maxlength="200"')}
      ${field('Empresa','company','Ex.: Estúdio Criativo','text',true,'maxlength="200"')}
      ${field('Link do anúncio','source_url','https://...','url',true,'maxlength="2000"')}
      ${field('Link para candidatura (opcional)','application_url','https://...','url',false,'maxlength="2000"')}
      <div class="dialog-field-pair">${field('Local ou remoto (opcional)','location','Ex.: Remoto','text',false,'maxlength="150"')}${field('Tipo de contrato (opcional)','contract_type','Ex.: CLT, PJ, estágio','text',false,'maxlength="100"')}</div>
      ${field('Remuneração (opcional)','compensation','Ex.: R$ 4.000','text',false,'maxlength="200"')}
      <label class="form-field"><span>Descrição (opcional)</span><textarea name="description" rows="3" maxlength="12000" placeholder="Informações relevantes do anúncio"></textarea></label>
      <p class="bank-dialog-help">A vaga será salva para revisão. Confira o anúncio e os links antes de aprovar uma candidatura.</p>`;
  }
  if(kind==='event'||kind==='event-edit'){
    if(kind==='event-edit'&&!data)return;
    title=kind==='event'?'Novo compromisso':'Editar compromisso';content=eventForm(data);
  }
  if(kind==='task'){title='Nova tarefa';content=`${field('O que precisa fazer?','title','Ex.: Finalizar apresentação', 'text',true,'maxlength="200"')}${field('Prazo (opcional)','due_date','','date')}<label class="form-field"><span>Prioridade</span><select name="priority"><option value="normal">Normal</option><option value="high">Alta</option><option value="low">Baixa</option></select></label><label class="form-field"><span>Notas (opcional)</span><textarea name="notes" rows="3" placeholder="Detalhes importantes"></textarea></label>`;}
  if(kind==='routine'){title='Nova atividade';content=`${field('Atividade','title','Ex.: Caminhada','text',true,'maxlength="200"')}${field('Horário (opcional)','time','','time')}`;}
  if(kind==='finance'||kind==='finance-edit'){
    const t=kind==='finance-edit'?data:null;
    if(kind==='finance-edit'&&!t)return;
    const type=t?.type||'expense';
    const selected=t?.category_standard||t?.category||(type==='income'?'Salário':'Alimentação');
    title=t?'Editar lançamento':'Novo lançamento';
    content=`<div class="segmented type-switch" role="radiogroup" aria-label="Tipo de lançamento">
        <label><input type="radio" name="type" value="expense" ${type==='expense'?'checked':''}><span>${icon('expense',15)} Despesa</span></label>
        <label><input type="radio" name="type" value="income" ${type==='income'?'checked':''}><span>${icon('income',15)} Entrada</span></label>
      </div>
      ${field('Descrição','description','Ex.: Mercado, projeto freelance','text',true,`maxlength="200" value="${escapeHTML(t?.description||'')}"`)}
      <div class="dialog-field-pair">${field('Valor (R$)','amount','0,00','text',true,`inputmode="decimal" value="${t?(t.amount_cents/100).toFixed(2).replace('.',','):''}"`)}${field('Data','occurred_on','','date',true,`value="${escapeHTML(t?.occurred_on||localDay())}"`)}</div>
      <label class="form-field"><span>Categoria</span><select name="category" id="finance-category-select">${categoryOptions(type,selected)}</select></label>
      ${t&&t.category&&t.category_standard&&t.category!==t.category_standard?`<p class="bank-dialog-help">Categoria original: ${escapeHTML(t.category)}. Ao salvar, o lançamento passa a usar a categoria escolhida.</p>`:''}`;
  }
  if(kind==='budget'){
    title=data?.category?'Editar orçamento':'Definir orçamento';
    content=`<p class="bank-dialog-help">Escolha um limite mensal. O Kito mostra quanto ainda pode gastar e avisa quando chegar perto.</p>
      <label class="form-field"><span>Categoria</span><select name="category" ${data?.category?'disabled':''}>${categoryOptions('expense',data?.category||'Alimentação')}</select></label>
      ${data?.category?`<input type="hidden" name="category" value="${escapeHTML(data.category)}">`:''}
      ${field('Limite por mês (R$)','amount','0,00','text',true,`inputmode="decimal" value="${data?.limitCents?(data.limitCents/100).toFixed(2).replace('.',','):''}"`)}`;
  }
  if(kind==='finance-bill'){
    title='Adicionar conta a pagar';
    content=`${field('Descrição','description','Ex.: Internet, aluguel, mensalidade','text',true,'maxlength="200"')}
      ${field('Valor (R$)','amount','0,00','text',true,'inputmode="decimal"')}
      <label class="form-field"><span>Categoria</span><select name="category">${bankCategoryOptions('Outras')}</select></label>
      ${field('Vencimento','due_on','','date',true,`value="${localDay()}"`)}
      <label class="bank-repeat-choice"><input type="checkbox" name="repeat_monthly"> Repetir todo mês</label>
      <p class="bank-dialog-help">Marque como paga após quitar a conta. Ela entrará no total em aberto até lá.</p>`;
  }
  if(kind==='bank-credentials'){
    title='Acesso à API Pluggy';
    content=window.wndBank?`<p class="bank-dialog-help">No Dashboard Pluggy, abra sua aplicação e copie as credenciais da API. Elas ficam protegidas no armazenamento do Windows.</p>${field('Client ID','clientId','Client ID da aplicação','text',true,'maxlength="200" autocomplete="off" spellcheck="false"')}${field('Client Secret','clientSecret','Client Secret da aplicação','password',true,'maxlength="500" autocomplete="new-password" spellcheck="false"')}${state.banking?.configured?'<button type="button" class="bank-clear-button" data-action="clear-bank-credentials">Excluir credenciais salvas neste computador</button>':''}`:'<p class="bank-dialog-help">No modo navegador, configure PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET nas variáveis de ambiente do servidor e reinicie-o. Abra a versão Windows para armazená-las com a proteção do sistema.</p>';
  }
  if(kind==='ai-key'){
    title='IA grátis com o Groq';
    content=`<p class="bank-dialog-help">1. Crie sua conta grátis e uma chave em <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">console.groq.com/keys</a>.<br>2. Cole a chave aqui. Ela fica protegida no Windows.</p>
      <p class="bank-dialog-help">Ao perguntar, vão para o Groq a sua pergunta e os totais do mês: entradas, saídas, saldo, contas e categorias. Nomes de pessoas, lojas, bancos e dados de conta não são enviados. Não escreva dados pessoais na pergunta. É preciso ter 18 anos ou mais, e as respostas não são recomendação profissional.</p>
      ${window.wndAssistant?`${field('Chave do Groq','key','gsk_...','password',true,'maxlength="200" autocomplete="new-password" spellcheck="false"')}${state.assistant.configured?'<button type="button" class="button subtle" data-action="clear-ai-key">Excluir chave salva</button>':''}`:'<p class="bank-dialog-help">Na versão web, defina GROQ_API_KEY no ambiente do servidor e reinicie-o.</p>'}`;
  }
  if(kind==='sync-account'){
    title='Conta do Kito';
    content=`<p class="bank-dialog-help">Use este e-mail e esta senha para entrar no app do celular. A senha precisa ter pelo menos 8 caracteres e fica guardada só neste computador.</p>${field('E-mail','email',state.sync?.account?.email||'voce@email.com','email',true,'maxlength="254" autocomplete="off"')}${field('Senha','password','Mínimo de 8 caracteres','password',true,'minlength="8" maxlength="200" autocomplete="new-password"')}`;
  }
  if(kind==='bank-item'){
    title='Adicionar conexão bancária';
    content=`<p class="bank-dialog-help">No Dashboard Pluggy, acesse sua aplicação → Demo → Itens Conectados. Copie o identificador da conexão desejada.</p>${field('itemId','itemId','xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx','text',true,'maxlength="36" autocomplete="off" spellcheck="false"')}`;
  }
  if(kind==='health-meal'){
    const now=new Date().toTimeString().slice(0,5);
    title='Registrar refeição';content=`${field('O que você comeu?','title','Ex.: Almoço, café da manhã','text',true,'maxlength="200"')}<div class="dialog-field-pair">${field('Data','day','','date',true,`value="${localDay()}" max="${localDay()}"`)}${field('Horário','time','','time',true,`value="${now}"`)}</div>`;
  }
  if(kind==='health-sleep'){
    const last=state.hub.health.sleep;
    title='Registrar sono';content=`<div class="dialog-field-pair">${field('Dormi às','bed','','time',true,`value="${last?.bed||'23:00'}"`)}${field('Acordei às','wake','','time',true,`value="${last?.wake||'07:00'}"`)}</div>${field('Dia em que acordei','day','','date',true,`value="${localDay()}" max="${localDay()}"`)}`;
  }
  if(kind==='shortcut'){title='Novo atalho';content=`${field('Nome','label','Ex.: WND Portfólio','text',true,'maxlength="200"')}${field('Endereço','url','https://...','url',true)}`;}
  if(kind==='space'){title='Criar espaço';content=`${field('Nome do espaço','title','Ex.: Projetos pessoais','text',true,'maxlength="100"')}<label class="form-field"><span>Descrição (opcional)</span><textarea name="description" rows="3" maxlength="800" placeholder="O que você quer organizar aqui?"></textarea></label>`;}
  if(kind==='space-edit'){
    const s=spaceForView();if(!s)return;
    title='Editar espaço';content=`${field('Nome','title','','text',true,`maxlength="100" value="${escapeHTML(s.title)}"`)}<label class="form-field"><span>Descrição</span><textarea name="description" maxlength="800">${escapeHTML(s.description)}</textarea></label>`;
  }
  if(kind==='space-item'){
    if(!spaceForView())return;
    title='Adicionar bloco';content=`<label class="form-field"><span>Tipo de bloco</span><select name="kind" id="block-kind"><option value="note">Nota</option><option value="check">Checklist</option><option value="link">Link</option></select></label>${field('Título','title','Dê um nome ao bloco','text',true,'maxlength="180"')}<label class="form-field"><span>Descrição (opcional)</span><textarea name="content" rows="4" maxlength="12000" placeholder="Anotações e detalhes"></textarea></label><label class="form-field block-url-field" hidden><span>Link completo</span><input name="url" placeholder="https://..." type="url"></label>`;
  }
  openDialog(title,kind==='ai-key'?'ASSISTENTE':kind.startsWith('bank-')?'OPEN FINANCE':kind==='finance-edit'||kind==='budget'?'FINANÇAS':kind.startsWith('event')?'CALENDÁRIO':'ADICIONAR',`<form data-form="${kind}" ${kind==='finance-edit'||kind==='event-edit'?`data-id="${escapeHTML(data.id)}"`:''} class="dialog-form">${content}${(kind==='bank-credentials'&&!window.wndBank)||(kind==='ai-key'&&!window.wndAssistant)?'<div class="form-actions"><button type="button" class="button outline" data-action="close-dialog">Fechar</button></div>':formActions('Salvar')}</form>`);
  if(kind==='space-item')$('#block-kind').dispatchEvent(new Event('change',{bubbles:true}));
}
// Etapa da candidatura enviada e situação da cobrança, no detalhe da vaga.
function stageMarkup(j){
  const due=followUpDue(j);
  const next=j.follow_up_due_at&&!due?new Date(j.follow_up_due_at):null;
  const followInfo=(j.stage||'')!==''?''
    :due?`<div class="follow-up-callout">${icon('clock',16)}<span><strong>Sem resposta há ${plural(daysSince(j.last_follow_up_at||j.submitted_at),'dia','dias')}.</strong> Uma mensagem curta costuma trazer retorno.</span><button type="button" class="button primary small-button" data-action="follow-up" data-id="${j.id}">Cobrar</button></div>`
    :next?`<p class="follow-up-next">Se não houver resposta, lembro de cobrar em ${fmtDate(localDayOf(next))}.</p>`
    :(j.follow_ups||0)>=2?'<p class="follow-up-next">Você já cobrou duas vezes. Se não houver retorno, marque como encerrada.</p>':'';
  return `<section class="job-stage" aria-label="Etapa da candidatura"><h3>Em que pé está?</h3>
    <div class="stage-options" role="group" aria-label="Etapa da candidatura">${STAGES.map(([id,label])=>`<button type="button" class="stage-option ${(j.stage||'')===id?'is-active':''}" data-action="set-stage" data-id="${j.id}" data-stage="${id}" aria-pressed="${(j.stage||'')===id}">${label}</button>`).join('')}</div>
    ${followInfo}</section>`;
}
const localDayOf = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
// Requisitos: vira lista quando o anúncio tem linhas ou marcadores; texto longo fica recolhido.
function requirementsMarkup(value){
  const raw=String(value||'').trim();
  if(!raw)return '';
  let lines=raw.split(/\r?\n+/).map(line=>line.replace(/^\s*(?:[-–—•·*▪●]|\d{1,2}[.)])\s+/,'').trim()).filter(Boolean);
  // Um bloco só, mas com marcadores no meio ("• a • b"): separa neles.
  if(lines.length===1&&/\s[•·▪●]\s/.test(lines[0]))lines=lines[0].split(/\s[•·▪●]\s/).map(line=>line.replace(/^[•·▪●]\s*/,'').trim()).filter(Boolean);
  const asList=lines.length>=2&&lines.every(line=>line.length<=260);
  const body=asList?`<ul class="job-req-list">${lines.map(line=>`<li>${escapeHTML(line)}</li>`).join('')}</ul>`:`<p>${text(raw)}</p>`;
  const long=raw.length>700;
  const title=asList?`Requisitos <span>${plural(lines.length,'item','itens')}</span>`:'Requisitos';
  return `<details class="job-description job-requirements" ${long?'':'open'}><summary><h3>${title}</h3>${long?`<small class="job-req-preview">${escapeHTML(raw.replace(/\s+/g,' ').slice(0,90))}…</small>`:''}</summary>${body}</details>`;
}
// Mensagem pronta no e-mail da própria pessoa. Corpo longo não cabe no endereço: vai pela área de transferência.
function composeUrl(provider,to,subject,body){
  const enc=encodeURIComponent,fits=enc(body).length<=(provider==='app'?1500:5000),text=fits?body:'';
  if(provider==='gmail')return `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to)}&su=${enc(subject)}&body=${enc(text)}`;
  if(provider==='outlook')return `https://outlook.live.com/mail/0/deeplink/compose?to=${enc(to)}&subject=${enc(subject)}&body=${enc(text)}`;
  return `mailto:${enc(to).replaceAll('%40','@')}?subject=${enc(subject)}&body=${enc(text.replace(/\r?\n/g,'\r\n'))}`;
}
const composeButtons=(id,kind,first='outline')=>`<div class="compose-buttons" role="group" aria-label="Abrir a mensagem pronta">${[['gmail','Gmail'],['outlook','Outlook'],['app','App de e-mail']].map(([key,label],index)=>`<button type="button" class="button ${index?'outline':first}" data-action="compose" data-provider="${key}" data-kind="${kind}" data-id="${id}">${index?label:`${icon('mail',16)} Abrir no ${label}`}</button>`).join('')}</div>`;
const emailSteps=j=>`<div class="job-email-steps"><p><strong>1.</strong> Abra a mensagem pronta para ${text(j.recipient)}.</p>${composeButtons(j.id,'apply','primary')}
  <p><strong>2.</strong> Anexe ${j.resume_name?text(j.resume_name):'o seu currículo'} e envie.</p>
  <div class="compose-buttons">${window.wndWindow?.openResumeFolder?`<button type="button" class="button outline" data-action="open-resume-folder">Abrir pasta dos currículos</button>`:''}<button type="button" class="button outline" data-action="mark-applied" data-id="${j.id}">${icon('check',16)} 3. Já enviei</button></div></div>`;
// Lembrete que coverLetter deixa quando falta o resumo (o servidor também recusa aprovar com ele).
const LETTER_GAP=/\[(?:Write a sentence or two|Descreva aqui)[^\]]*\]/;
function jobDetail(id){
  const j=state.jobs.find(j=>j.id===id);if(!j)return toast('Oportunidade não encontrada.','error');
  const editable=j.status==='pending_review';
  const canReject=['approved','needs_action','failed'].includes(j.status);
  const safeLink = raw => { try { const url=new URL(raw); return ['https:','http:'].includes(url.protocol)?url.href:''; } catch { return ''; } };
  const applicationUrl=safeLink(j.application_url || j.source_url);
  const sourceUrl=safeLink(j.source_url);
  const score=Number.isInteger(j.match_score)?j.match_score:null;
  const highlights=jobHighlights(j);
  const details=[["Empresa",j.company],["Local",j.location||'Não informado'],["Modalidade",j.contract_type||'Não informada'],["Remuneração",j.compensation||'Não divulgada'],["Origem",j.source||'Não informada'],["Prazo",j.deadline?fmtDate(j.deadline):'Não informado'],["Verificação",j.verified_at?`Verificada em ${fmtTime(j.verified_at)}`:'Não verificada'],["Envio",j.channel==='email'?'Por e-mail':j.channel==='form'?'Formulário no site':'Manual']];
  const why=score!==null||highlights.length||j.match_reason?`<section class="job-why">
    <div class="job-why-score">${score!==null?ringMeter(score,{tone:scoreTone(score),size:56,stroke:6,text:String(score),label:`Aderência ${score} de 100`}):iconTile('spark','accent',{size:'lg',round:true})}
      <div><h3>Por que combina</h3><p>${score!==null?`Aderência estimada de ${score}/100 com as suas preferências.`:'Avaliação feita a partir das suas preferências.'}</p></div></div>
    ${highlights.length?`<ul class="job-why-list">${highlights.map(h=>`<li>${icon('check',15)}<span>${escapeHTML(h)}</span></li>`).join('')}</ul>`:j.match_reason?`<p class="job-why-text">${text(j.match_reason)}</p>`:''}
    ${j.match_highlights?.matched_keywords?.length?`<div class="job-why-keywords"><span>Palavras encontradas</span>${j.match_highlights.matched_keywords.map(k=>`<span class="job-highlight">${escapeHTML(k)}</span>`).join('')}</div>`:''}
  </section>`:'';
  const deleteAction=`<button type="button" class="button danger-text" data-action="delete-job" data-id="${j.id}">Excluir vaga</button>`;
  const folder=state.resumeFolder;
  const resumeHelp=j.resume_outside_folder
    ?`<span class="resume-warning">${icon('shield',13)} Este currículo está fora da pasta ${folder?`<strong>${escapeHTML(folder)}</strong>`:'de currículos do Kito'}. Você pode salvar a vaga normalmente, mas para enviar por e-mail mova o arquivo para essa pasta e informe o nome dele aqui.</span>`
    :`Use um PDF, DOC ou DOCX salvo ${folder?`em <strong>${escapeHTML(folder)}</strong>`:'na pasta de currículos do Kito'}. Pode informar só o nome do arquivo.`;
  const recipientNote=j.channel==='email'&&j.requires_recipient_confirmation?`<p class="job-confirm-hint">${icon('shield',15)}<span>O destinatário veio da importação e ainda não foi confirmado. Você vai revisar destinatário e anexo antes do envio.</span></p>`:'';
  // Anúncio em inglês com apresentação em português (ou o contrário): sugere trocar.
  const otherLanguage=j.letter_language==='en'?'pt':'en';
  const mismatch=j.job_language&&j.job_language!==j.letter_language;
  const languageBar=editable?`<div class="letter-language ${mismatch?'is-mismatch':''}">${icon(mismatch?'spark':'note',15)}<span>${mismatch?`O anúncio está em ${j.job_language==='en'?'inglês':'português'}, e a apresentação em ${j.letter_language==='en'?'inglês':'português'}.`:`Apresentação em ${j.letter_language==='en'?'inglês':'português'}.`}</span><button type="button" class="${mismatch?'button primary small-button':'auto-search-action'}" data-action="letter-language" data-id="${j.id}" data-language="${otherLanguage}">Gerar em ${otherLanguage==='en'?'inglês':'português'}</button></div>`:'';
  const form=editable?`<form data-form="opportunity" data-id="${j.id}" class="dialog-form job-form">${languageBar}${LETTER_GAP.test(j.cover_letter)?`<p class="job-confirm-hint">${icon('note',15)}<span>Complete o trecho entre colchetes com a sua experiência antes de aprovar.</span></p>`:''}<label class="form-field"><span>Apresentação personalizada</span><textarea rows="8" name="cover_letter" placeholder="Apresentação a ser revisada antes de aprovar">${escapeHTML(j.cover_letter)}</textarea></label><div class="two-fields">${field('Assunto do e-mail','subject','','text',false,`value="${escapeHTML(j.subject)}"`)}${field('Destinatário (se envio por e-mail)','recipient','','email',false,`value="${escapeHTML(j.recipient)}"`)}</div>${recipientNote}<label class="form-field"><span>Currículo</span><input name="resume_path" type="text" placeholder="curriculo.pdf" value="${escapeHTML(j.resume_outside_folder?j.resume_path:(j.resume_name||j.resume_path||''))}"><small>${resumeHelp}</small></label><label class="form-field"><span>Ajustes no currículo</span><textarea rows="2" name="resume_notes">${escapeHTML(j.resume_notes)}</textarea></label><div class="form-actions split-actions"><div><button type="button" class="button danger-text" data-action="reject-job" data-id="${j.id}">Rejeitar</button>${deleteAction}</div><div><button class="button outline" type="submit">Salvar alterações</button><button class="button primary" type="button" data-action="approve-job" data-id="${j.id}">${icon('check',16)} Aprovar</button></div></div></form>`:`<section class="read-only-letter"><h3>Apresentação preparada</h3><p>${j.cover_letter?escapeHTML(j.cover_letter).replaceAll('\n','<br>'):'Nenhuma apresentação cadastrada.'}</p>${j.resume_name||j.resume_path?`<div class="spec-row"><span>Currículo</span><strong>${text(j.resume_name||j.resume_path)}</strong></div>`:''}${j.channel==='email'&&j.recipient?`<div class="spec-row"><span>Destinatário</span><strong>${text(j.recipient)}</strong></div>`:''}</section><div class="form-actions">${j.status==='approved'&&j.channel==='email'?`<button type="button" class="button outline" data-action="send-manual" data-id="${j.id}">Enviar pelo meu e-mail</button>`:''}${j.status==='approved'?button('Preparar arquivos','packet-job','download'):''}${canReject?`<button type="button" class="button danger-text" data-action="reject-job" data-id="${j.id}">Rejeitar vaga</button>`:''}${!['submitting','submitted'].includes(j.status)?deleteAction:''}<button class="button outline" data-action="close-dialog">Fechar</button></div>`;
  const links=`<div class="job-links">${sourceUrl?`<a href="${escapeHTML(sourceUrl)}" target="_blank" rel="noopener noreferrer">Anúncio original ${icon('external',14)}</a>`:''}${applicationUrl?`<a href="${escapeHTML(applicationUrl)}" target="_blank" rel="noopener noreferrer" class="${j.channel==='email'?'':'job-apply-link'}">${j.channel==='email'?'Página da oportunidade':'Candidatar-se no site'} ${icon('external',14)}</a>`:''}</div>`;
  const disclaimer=j.channel==='email'?(state.mailStatus?.configured?'Ao aprovar, você confirma destinatário e anexo. Depois disso o Gmail conectado envia a apresentação e o currículo.':'Ao aprovar, o Kito prepara a mensagem para você enviar pelo seu e-mail, anexando o currículo.'):'Ao aprovar, o Kito copia sua apresentação e abre a inscrição no site da vaga. Cole o texto e envie por lá.';
  openDialog(j.title.toString(),`${j.company} · ${j.status==='submitted'&&j.stage?stageLabel(j.stage):statuses[j.status]}`,`<div class="job-detail-intro">${statusBadge(j.status,j.stage)}${links}</div>${j.status==='submitted'?stageMarkup(j):''}${j.status==='needs_action'&&j.channel==='email'?(j.manual_mail?emailSteps(j):`<p class="job-confirm-hint">${icon('shield',15)}<span>O Kito já tentou enviar esta candidatura. Confira a pasta Enviados do seu e-mail antes de mandar de novo.</span></p>`):j.status==='needs_action'?`<div class="job-apply-steps">${applicationUrl?`<a href="${escapeHTML(applicationUrl)}" class="button primary job-apply-action" target="_blank" rel="noopener noreferrer">${icon('external',16)} 1. Abrir inscrição</a>`:''}<button type="button" class="button outline" data-action="mark-applied" data-id="${j.id}">${icon('check',16)} 2. Já me candidatei</button></div>`:''}${why}<div class="detail-grid">${details.map(([a,b])=>`<div><span>${a}</span><strong>${text(b)}</strong></div>`).join('')}</div>${requirementsMarkup(j.requirements)}${j.verification_notes?`<div class="verification-note">${icon('shield',17)}${text(j.verification_notes.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g,stamp=>fmtTime(stamp)))}</div>`:''}${form}<p class="dialog-disclaimer">${disclaimer}</p>`);
  $('#dialog').dataset.jobId=id;
  // A vaga abre pelo começo; o primeiro campo fica no meio e puxaria a rolagem para lá.
  $('#close-dialog').focus();$('#dialog-body').scrollTop=0;
}
// Cobrança: rascunho revisável. Pelo Gmail só com a conversa da candidatura e clique do usuário;
// sem Gmail, o texto é copiado e o usuário marca como cobrada.
async function followUpDialog(id){
  const j=state.jobs.find(job=>job.id===id);if(!j)return toast('Candidatura não encontrada.','error');
  let draft;
  try{draft=await api(`/api/opportunities/${encodeURIComponent(id)}/follow-up`);}
  catch(error){return toast(error.message,'error');}
  const own=!draft.gmail&&j.channel==='email'&&j.recipient;
  state.followSubject=draft.subject||'';
  const via=own?'Abra no seu e-mail, envie e marque como cobrada.':draft.gmail?'Vai como resposta na conversa com a empresa no seu Gmail.':draft.threadId?'Conecte o Gmail em Correio para enviar daqui, ou copie o texto.':'Esta candidatura foi feita pelo site. Copie o texto e envie pelo canal da vaga (e-mail do recrutador, LinkedIn ou formulário).';
  const actions=draft.gmail
    ?`<button type="button" class="button outline" data-action="record-follow-up" data-id="${j.id}">Já cobrei por outro canal</button><button type="button" class="button primary" data-action="send-follow-up" data-id="${j.id}">${icon('mail',16)} Enviar pelo Gmail</button>`
    :`<button type="button" class="button outline" data-action="copy-follow-up">${icon('note',16)} Copiar texto</button><button type="button" class="button primary" data-action="record-follow-up" data-id="${j.id}">${icon('check',16)} Marcar como cobrada</button>`;
  openDialog(`Cobrar ${j.company}`,'ACOMPANHAMENTO',`<div class="follow-up-dialog">
    <p class="follow-up-context">${escapeHTML(j.title)} · enviada há ${plural(daysSince(j.submitted_at),'dia','dias')}${j.follow_ups?` · ${j.follow_ups}ª cobrança já feita`:''}</p>
    ${!draft.gmail?`<div class="spec-row"><span>Assunto sugerido</span><strong>${escapeHTML(draft.subject)}</strong></div>`:''}
    <label class="form-field"><span>Mensagem${draft.language==='en'?' (em inglês, como o anúncio)':''}</span><textarea id="follow-up-message" rows="10" maxlength="16000">${escapeHTML(draft.body)}</textarea><small>${escapeHTML(via)} Revise antes de enviar.</small></label>
    <div class="form-actions split-actions"><div><button type="button" class="button outline" data-action="snooze-follow-up" data-id="${j.id}">Lembrar em 3 dias</button></div><div>${actions}</div></div>${own?composeButtons(j.id,'follow'):''}
  </div>`);
}
// Confirmação obrigatória antes de aprovar um envio por e-mail: destinatário e anexo em destaque.
function confirmEmailApplication(job, values){
  const recipient=String(values?.recipient??job.recipient??'').trim();
  const resume=String(values?.resume_path??job.resume_name??job.resume_path??'').trim();
  const fileName=resume.split(/[\\/]/).pop();
  return new Promise(resolve=>{
    const previousFocus=document.activeElement;
    const backdrop=document.createElement('div');
    backdrop.className='kito-confirm-backdrop';
    backdrop.innerHTML=`<section class="kito-confirm job-send-confirm" role="alertdialog" aria-modal="true" aria-labelledby="job-send-title" aria-describedby="job-send-detail">
      <span class="dialog-label">ENVIO POR E-MAIL</span>
      <h2 id="job-send-title">Confirmar envio da candidatura</h2>
      <p id="job-send-detail">${state.mailStatus?.configured?'O Gmail conectado vai enviar sua apresentação para este endereço.':'Você vai enviar pelo seu e-mail para este endereço.'} Confira antes de continuar.</p>
      <div class="send-summary">
        <div class="send-summary-row">${iconTile('mail','blue',{round:true})}<span><small>Para</small><strong class="send-recipient"></strong></span></div>
        <div class="send-summary-row">${iconTile('note','indigo',{round:true})}<span><small>Anexo</small><strong class="send-attachment"></strong></span></div>
        <div class="send-summary-row">${iconTile('briefcase','orange',{round:true})}<span><small>Vaga</small><strong class="send-job"></strong></span></div>
      </div>
      <div class="kito-confirm-actions"><button type="button" class="button outline" data-confirm="cancel">Revisar</button><button type="button" class="button primary" data-confirm="accept">Confirmar e aprovar</button></div>
    </section>`;
    backdrop.querySelector('.send-recipient').textContent=recipient||'Nenhum destinatário informado';
    backdrop.querySelector('.send-attachment').textContent=fileName||'Sem currículo anexado';
    backdrop.querySelector('.send-job').textContent=`${job.title} · ${job.company}`;
    const accept=backdrop.querySelector('[data-confirm="accept"]');
    if(!recipient)accept.disabled=true;
    document.body.append(backdrop);
    const buttons=[...backdrop.querySelectorAll('button:not(:disabled)')];
    const finish=confirmed=>{backdrop.remove();if(previousFocus?.isConnected)previousFocus.focus();resolve(confirmed);};
    backdrop.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish(false);}
      if(event.key==='Tab'){const first=buttons[0],last=buttons.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
    });
    backdrop.addEventListener('click',event=>{
      if(event.target===backdrop)finish(false);
      else if(event.target.closest('[data-confirm]'))finish(event.target.closest('[data-confirm]').dataset.confirm==='accept');
    });
    buttons[0].focus();
  });
}
// Uma dica por vez, para o motivo mais frequente que o usuário consegue resolver.
const DIAGNOSTIC_TIPS=[
  [/^Remota, mas não aceita/,'Muitas vagas remotas pedem outro país. Se você pode trabalhar para fora, acrescente termos em "Regiões aceitas em vagas remotas".'],
  [/^Presencial fora das suas cidades/,'Acrescente cidades vizinhas em "Cidades ou regiões aceitas" ou marque "Somente vagas remotas".'],
  [/^Aderência abaixo/,'Baixe um pouco a "Pontuação mínima" para ver mais resultados.'],
  [/^Cargo de liderança/,'Desmarque "Ignorar cargos seniores e de liderança" se quiser ver essas vagas.'],
  [/^Termo excluído/,'Revise os "Termos a evitar": algum pode estar cortando vagas boas.'],
  [/^Cargo fora das suas áreas/,'Quase tudo ficou fora da sua área. Acrescente cargos parecidos às palavras-chave (ex.: "videomaker", "animador").'],
  [/^Limite de/,'A busca atingiu o limite desta rodada. Busque de novo mais tarde para ver o restante.']
];
function diagnosticsMarkup(diag,added=0){
  const reasons=(diag?.reasons||[]).filter(r=>r.reason!=='Repetida em outra fonte'&&r.reason!=='Já estava no Kito');
  if(!reasons.length)return '';
  const top=reasons.slice(0,5),max=Math.max(...top.map(r=>r.count),1);
  const tip=DIAGNOSTIC_TIPS.find(([pattern])=>pattern.test(reasons[0].reason)&&(reasons[0].reason!=='Cargo fora das suas áreas'||reasons.length===1||reasons[0].count>reasons.reduce((s,r)=>s+r.count,0)*0.95))?.[1]
    ||DIAGNOSTIC_TIPS.find(([pattern])=>reasons.slice(0,3).some(r=>r.reason!=='Cargo fora das suas áreas'&&pattern.test(r.reason)))?.[1]||'';
  const samples=diag.samples||[];
  return `<section class="search-diagnostics" aria-labelledby="diag-title">
    <h3 id="diag-title">Por que vagas ficaram de fora</h3>
    <ul class="reason-bars">${top.map(r=>`<li><span class="reason-label">${escapeHTML(r.reason.replace(/\.$/,''))}</span><span class="reason-count">${r.count}</span><progress class="progress-meter compact reason-meter" value="${Math.max(2,Math.round(r.count/max*100))}" max="100" aria-hidden="true"></progress></li>`).join('')}</ul>
    ${tip&&added<5?`<p class="diagnostic-tip">${icon('spark',15)}<span>${escapeHTML(tip)}</span></p>`:''}
    ${samples.length?`<details class="reason-samples"><summary>Vagas da sua área que não entraram <span>${samples.length}</span></summary><div class="reason-sample-list">${samples.map(s=>`<div class="reason-sample"><div><strong>${escapeHTML(s.title)}</strong><small>${escapeHTML([s.company,s.source,s.location].filter(Boolean).join(' · '))}</small><em>${escapeHTML(s.reason)}</em></div>${/^https:\/\//.test(s.url)?`<a class="button outline small" href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">Abrir ${icon('external',13)}</a>`:''}</div>`).join('')}</div></details>`:''}
  </section>`;
}
function parseRunDetails(run){try{return run?.details?JSON.parse(run.details):null;}catch{return null;}}
function runDetailsDialog(id){
  const run=(state.activity?.runs||[]).find(r=>String(r.id)===String(id));
  const details=parseRunDetails(run);
  if(!run||!details)return toast('Esta busca não tem detalhes salvos.','error');
  searchResultDialog({found:run.found,added:run.added,excluded:details.excluded,duplicates:details.duplicates,sources:details.sources,diagnostics:details.diagnostics},
    `${details.trigger==='auto'?'Busca automática':'Busca manual'} · ${fmtTime(run.started_at)}`);
}
// Resultado da busca por fonte: encontradas, novas, erros e fontes puladas pelo intervalo mínimo.
function searchResultDialog(result,title='Resultado da busca'){
  const sources=result.sources||[];
  openDialog(title,'VAGAS',`<div class="search-result">
    <div class="search-result-summary">${metricCard({icon:'briefcaseSearch',tone:'blue',label:'Anúncios analisados',value:String(result.found||0)})}${metricCard({icon:'spark',tone:'green',label:'Vagas novas',value:String(result.added||0)})}${metricCard({icon:'dots',tone:'gray',label:'Fora do perfil ou repetidas',value:String((result.excluded||0)+(result.duplicates||0))})}</div>
    ${result.added&&result.diagnostics?.reasons?.length?`<details class="search-sources-wrap"><summary>O que ficou de fora</summary>${diagnosticsMarkup(result.diagnostics,result.added)}</details>`:diagnosticsMarkup(result.diagnostics,result.added)}
    <details class="search-sources-wrap" ${!result.diagnostics?.reasons?.length||sources.some(s=>s.error&&!s.skipped)?'open':''}><summary>Fontes consultadas <span>${sources.length}</span>${sources.some(s=>s.error&&!s.skipped)?'<em>com falha</em>':''}</summary>
    <div class="list-plain search-sources">${sources.map(s=>{
      const tone=s.error?'red':s.skipped?'gray':s.added?'green':'blue';
      const status=s.error?`Falhou: ${s.error}`:s.skipped?'Consultada há pouco. Tente de novo mais tarde.':`${s.found} anúncios · ${s.added} ${s.added===1?'nova':'novas'} · ${s.duplicates||0} repetidas · ${s.excluded||0} fora do perfil`;
      return `<div class="list-row">${iconTile(s.error?'close':s.skipped?'clock':'check',tone,{round:true,size:'sm'})}<div class="row-body"><strong>${escapeHTML(s.name)}</strong><small>${escapeHTML(status)}</small></div></div>`;
    }).join('')}</div></details>
    ${result.added||result.diagnostics?.reasons?.length?'':'<p class="bank-dialog-help">Nenhuma vaga nova dentro do seu perfil. Ajuste as palavras-chave ou a pontuação mínima em Preferências para ampliar a busca.</p>'}
    <div class="form-actions">${button('Preferências','go-settings-vagas','settings','button outline')}${result.added?button('Revisar vagas novas','go-vagas','check','button primary'):'<button type="button" class="button primary" data-action="close-dialog">Fechar</button>'}</div>
  </div>`);
}
function historyDialog(){const h=state.activity||{runs:[],events:[]};openDialog('Histórico de buscas','EXECUÇÕES',`<div class="history-block"><h3>Execuções recentes</h3>${h.runs.length?h.runs.map(r=>{const details=parseRunDetails(r);const kind=details?.trigger==='auto'?' · automática':'';const inner=`<span>${fmtTime(r.started_at)}</span><strong>${r.status==='completed'?'Concluída':r.status==='running'?'Em andamento':'Falhou'}${kind}</strong><small>${r.added} novas · ${r.found} encontradas</small>`;return details?`<button type="button" class="history-row is-clickable" data-action="run-details" data-id="${r.id}" aria-label="Ver detalhes da busca de ${fmtTime(r.started_at)}">${inner}${icon('chevron',14)}</button>`:`<div class="history-row">${inner}</div>`;}).join(''):'<p class="empty-small">Nenhuma execução registrada neste banco de dados.</p>'}</div><div class="history-block"><h3>Atividade das vagas</h3>${h.events.length?h.events.slice(0,12).map(r=>`<div class="history-row"><span>${fmtTime(r.created_at)}</span><strong>${text(r.type)}</strong><small>${text(r.detail)}</small></div>`).join(''):'<p class="empty-small">Sem atividades registradas.</p>'}</div>`);}

async function mutate(action, id, payload={}){await api(`/api/${action}/${id}`,payload);await load();}
// O botão vira o próprio andamento e, no envio de formulário, a confirmação.
async function withBusy(el, work){
  if(el?.disabled)return;
  const button=el?.matches?.('button')?el:null,started=performance.now();
  let ok=false;
  try{if(el)el.disabled=true;button?.classList.add('is-busy');await work();ok=true;}
  catch(error){toast(error.message,'error');}
  finally{
    if(el)el.disabled=false;
    button?.classList.remove('is-busy');
    if(ok&&button?.type==='submit'&&button.isConnected&&cancelledAt<started){button.classList.add('is-done');setTimeout(()=>button.classList.remove('is-done'),900);}
  }
}
let bankSyncInFlight=null;
let lastBankSyncAttemptAt=0;
const BANK_REFRESH_INTERVAL=60*60*1000;
const BANK_FAILURE_RETRY=5*60*1000;
function connectedBanks(){
  return state.banking?.configured && (state.banking.items||[]).length>0;
}
async function syncBanks({automatic=false}={}){
  if(bankSyncInFlight)return bankSyncInFlight;
  lastBankSyncAttemptAt=Date.now();
  let stopPhases;
  bankSyncInFlight=(async()=>{
    try{
      stopPhases=window.kitoMotion?.phases($('#footer-sync'),['Pedindo atualização aos bancos…','Aguardando os bancos e importando os lançamentos…'],5000);
      const result=await api('/api/banking/sync',{}).finally(()=>stopPhases?.());
      state.bankSyncError=result.failures.length?`${result.failures.length} conexão(ões) com erro.`:null;
      await load({silent:automatic,forceRender:true});
      if(!automatic){
        if(result.failures.length)toast(`${result.synced} sincronizada(s). ${result.failures.length} conexão(ões) com erro.`, 'error');
        else toast(`${result.synced} conexão(ões) sincronizada(s).`);
      }
      return result;
    }catch(error){
      state.bankSyncError=error.message;
      await load({silent:true,forceRender:true});
      if(!automatic)throw error;
      return null;
    }finally{bankSyncInFlight=null;}
  })();
  return bankSyncInFlight;
}
async function refreshAll(){
  const bankResult=connectedBanks()?await syncBanks({automatic:true}):undefined;
  const updated=await load();
  if(!updated || bankResult===null || bankResult?.failures.length){
    toast('Atualização parcial. Confira o estado das conexões bancárias.','error');
  }else toast(bankResult?'Dados e bancos sincronizados.':'Dados locais atualizados.');
}
function editingInProgress(){
  if(!dialogBackdrop.hidden || !$('#command-backdrop').hidden)return true;
  const active=document.activeElement;
  return Boolean(active?.closest('#main-content') && active.matches('input, textarea, select, [contenteditable="true"]'));
}
async function refreshVisibleData(){
  if(document.hidden || !state.hub)return;
  if(Date.now()-lastLoadedAt>=55000)await load({silent:true});
  await refreshMail({inbox:state.view==='correio'&&!editingInProgress()}).catch(()=>{});
  if(!connectedBanks() || bankSyncInFlight)return;
  const synced=(state.banking.items||[]).map(item=>Date.parse(item.last_synced_at));
  if(!state.bankSyncError && synced.every(time=>Number.isFinite(time) && Date.now()-time<BANK_REFRESH_INTERVAL) &&
      !state.banking.items.some(item=>item.last_error))return;
  const retryDelay=state.bankSyncError || state.banking.items.some(item=>item.last_error)?BANK_FAILURE_RETRY:BANK_REFRESH_INTERVAL;
  if(Date.now()-lastBankSyncAttemptAt<retryDelay)return;
  await syncBanks({automatic:true});
}
setInterval(()=>{refreshVisibleData().catch(()=>{});},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshVisibleData().catch(()=>{});});
window.addEventListener('focus',()=>{refreshVisibleData().catch(()=>{});});
// Disparado pelo aplicativo Windows quando a busca automática traz vagas novas.
window.addEventListener('kito:refresh',()=>{load({silent:true}).catch(()=>{});});
document.addEventListener('focusout',()=>{
  if(!pendingRefreshRender)return;
  setTimeout(()=>{if(pendingRefreshRender && !editingInProgress()){pendingRefreshRender=false;render();}},100);
});
document.addEventListener('click',event=>{
  for(const menu of document.querySelectorAll('details.row-menu[open]'))if(!menu.contains(event.target))menu.open=false;
},true);
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  const menu=document.activeElement?.closest?.('details.row-menu[open]')||document.querySelector('details.row-menu[open]');
  if(menu){event.preventDefault();event.stopPropagation();menu.open=false;menu.querySelector('summary')?.focus();}
},true);
document.addEventListener('click',async event=>{
  const nav=event.target.closest('a[data-view]');if(nav){event.preventDefault();navigate(nav.dataset.view,true,true);return;}
  const target=event.target.closest('[data-action]');if(!target)return;
  const {action,id}=target.dataset;
  if(action==='check-updates')return checkKitoUpdates({manual:true});
  if(action==='download-update'){toast('Preparando a atualização…');return window.wndWindow?.openUpdate?.().catch(()=>toast('Não foi possível atualizar. Tente pela página de download.','error'));}
  if(action==='set-theme'){
    applyTheme(target.dataset.theme);
    render();
    return;
  }
  if(action==='set-accent'){
    applyAccent(target.dataset.accent);
    render();
    return;
  }
  if(action==='toggle-balance-visibility'){
    hideBalances=!hideBalances;
    localStorage.setItem('kito.hideBalances', String(hideBalances));
    render();
    return;
  }
  if(action==='tip-next'){tipOffset++;render();return;}
  if(action==='tip-done'){
    const done=tipsDone();done.add(id);
    try{localStorage.setItem('kito.tipsDone',JSON.stringify([...done]));}catch{}
    tipOffset=0;render();return;
  }
  if(action==='mail-filter'){
    state.mailFilter=target.dataset.filter||'all';render();return;
  }
  if(action==='mail-close-thread'){
    state.mailThread=null;state.mailDraft='';render();return;
  }
  if(action==='mail-open-thread')return withBusy(target,async()=>openMailThread(id));
  if(action==='mail-sync')return withBusy(target,async()=>{
    await api('/api/mail/sync',{});
    await refreshMail({inbox:true});
    await load({silent:true});
    toast('Correio e candidaturas sincronizados.');
  });
  if(action==='mail-disconnect')return withBusy(target,async()=>{
    if(!await confirmKito('Desconectar sua conta de e-mail do Kito?'))return;
    await api('/api/mail/disconnect',{});
    await refreshMail();
    toast('Gmail desconectado deste computador.');
  });
  if(action==='mail-connect')return connectMail();
  if(action==='mail-connect-cancel')return cancelMailConnect();
  if(action==='edit-bank-category'){
    let entry=state.banking?.transactions?.find(t=>t.id===id);
    if(!entry){
      const row=(state.financeOverview?.transactions||[]).find(t=>t.source==='bank'&&t.id===id);
      if(row)entry={id:row.id,description:row.description,amount_cents:row.amountCents,currency:row.currency,
        category_label:row.category,category_override:row.overridden?row.category:''};
    }
    if(!entry)return toast('Movimentação não encontrada.','error');
    const options=`<option value="">Automática (${text(entry.category_label)})</option>${bankCategoryOptions(entry.category_override)}`;
    return openDialog('Corrigir categoria','MOVIMENTAÇÃO BANCÁRIA',
      `<form data-form="bank-category" data-id="${escapeHTML(id)}" class="dialog-form">
        <p class="bank-dialog-help">${text(entry.description)} · ${displayBankMoney(Math.abs(entry.amount_cents),entry.currency)}</p>
        <label class="form-field"><span>Categoria</span><select name="category">${options}</select></label>
        ${formActions('Salvar categoria')}</form>`);
  }
  if(action==='delete-finance-bill')return withBusy(target,async()=>{
    if(!await confirmKito('Excluir esta conta a pagar e o histórico dos seus pagamentos?'))return;
    await api(`/api/finance/bills/${id}/delete`,{});
    await load();toast('Conta excluída.');
  });
  if(action==='sync-bank')return withBusy(target,async()=>{
    await syncBanks();
  });
  if(action==='refresh-bank-item')return withBusy(target,async()=>{
    const result=await api(`/api/banking/items/${encodeURIComponent(id)}/refresh`,{});
    await load({forceRender:true});
    toast(result.message || (result.pending?'Atualização bancária pendente.':'Atualização confirmada. Movimentações importadas.'));
  });
  if(action==='remove-bank-item')return withBusy(target,async()=>{
    if(!await confirmKito('Remover esta conexão e seus dados bancários importados do Kito? A conexão no Pluggy continuará ativa.'))return;
    await api(`/api/banking/items/${encodeURIComponent(id)}/remove`,{});
    await load();toast('Conexão removida do Kito.');
  });
  if(action==='clear-bank-credentials')return withBusy(target,async()=>{
    if(!window.wndBank||!await confirmKito('Excluir as credenciais Pluggy guardadas neste computador?'))return;
    await window.wndBank.clearCredentials();
    closeDialog();await load();toast('Credenciais locais excluídas.');
  });
  if(action==='finance-month')return withBusy(target,async()=>{
    const current=localDay().slice(0,7);
    const base=state.financeMonth||current;
    const value=target.dataset.value;
    const next=value==='current'?current:shiftMonth(base,value==='prev'?-1:1);
    if(next>current)return;
    await showFinanceMonth(next===current?null:next);
  });
  if(action==='finance-range'){state.financeRange=target.dataset.value==='six'?'six':'month';render();return;}
  if(action==='finance-category'){
    const value=target.dataset.value||'';
    state.financeCategory=state.financeCategory===value?'':value;
    render();
    if(state.financeCategory)main.querySelector('.finance-movements')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
    return;
  }
  if(action==='finance-show-all'){state.financeShowAll=!state.financeShowAll;render();return;}
  if(action==='bank-show-all'){state.bankShowAll=!state.bankShowAll;state.bankExpanded.movements=true;render();main.querySelector('[data-bank-section="movements"]')?.scrollIntoView({block:'nearest'});return;}
  if(action==='edit-transaction'){
    let entry=(state.hub.transactions||[]).find(t=>String(t.id)===String(id));
    if(!entry){
      const row=(state.financeOverview?.transactions||[]).find(t=>t.source==='manual'&&String(t.id)===String(id));
      if(row)entry={id:row.id,description:row.description,type:row.kind==='income'?'income':'expense',amount_cents:row.amountCents,
        category:row.categoryOriginal||row.category,category_standard:row.category,occurred_on:row.date};
    }
    if(!entry)return toast('Lançamento não encontrado.','error');
    return addDialog('finance-edit',entry);
  }
  if(action==='edit-budget')return addDialog('budget',{category:target.dataset.category,limitCents:Number(target.dataset.limit)});
  if(action==='remove-budget')return withBusy(target,async()=>{
    if(!await confirmKito(`Remover o orçamento de ${target.dataset.category}? Os gastos continuam registrados.`))return;
    await api('/api/finance/budgets/remove',{category:target.dataset.category});
    await load();toast('Orçamento removido.');
  });
  if(action==='go-automation'){
    // Busca pausada por falta de áreas leva direto ao campo que resolve; senão, ao painel de automação.
    closeDialog();
    const paused=state.hub.automation?.last_search?.status==='config';
    state.settingsSection='vagas';
    navigate('settings',true,false);
    main.querySelector(paused?'.job-preferences-panel':'.automation-panel')?.scrollIntoView({block:'start'});
    main.querySelector(paused?'.job-preferences-form textarea[name="keywords"]':'.automation-panel .switch-input')?.focus({preventScroll:true});
    return;
  }
  if(action==='notifications')return toggleNotifications();
  if(action==='settings-section'){state.settingsSection=target.dataset.value;render();main.querySelector(`.settings-nav-item[data-value="${state.settingsSection}"]`)?.focus({preventScroll:true});return;}
  if(action.startsWith('go-settings-')){state.settingsSection=action.slice(12);closeDialog();closeNotifications();return navigate('settings',true,true);}
  if(action.startsWith('go-')){closeDialog();closeNotifications();return navigate(action.slice(3),true,true);}
  if(action==='health-step')return setHealthMeasure(target.dataset.key,healthMeasures()[target.dataset.key]+Number(target.dataset.step));
  if(action==='save-health')return withBusy(target,async()=>{
    const m=healthMeasures();
    await api('/api/health/measures',{day:localDay(),height_cm:Math.round(m.height),weight_g:Math.round(m.weight*1000)});
    healthDraft=null;await load({forceRender:true});toast('Medidas salvas.');
  });
  if(action==='remove-health-meal')return withBusy(target,async()=>{
    if(!await confirmKito('Remover esta refeição?'))return;
    await api(`/api/health/meals/${target.dataset.id}/delete`,{});await load();toast('Refeição removida.');
  });
  if(action==='assistant-ask')return askKito(target.dataset.value);
  if(action==='cloud-signin'){
    const provider=target.dataset.value;
    state.cloudBusy=provider;render();
    try{const result=await window.wndCloud.signIn(provider);await afterSignIn(result);if(result.backup?.locked)openPassphraseGate(result.backup.locked);}
    catch(error){const message=cloudMessage(error);if(!/novo login|cancelado/i.test(message))toast(message,'error');}
    finally{if(state.cloudBusy===provider){state.cloudBusy=null;render();}}
    return;
  }
  if(action==='cloud-backup')return withBusy(target,async()=>{
    const choice=target.dataset.value;
    if(choice==='cloud'&&!await confirmKito('Trocar os dados deste computador pelos da conta? Antes, o Kito guarda uma cópia dos dados atuais na pasta backups.'))return;
    if(choice==='local'&&!await confirmKito('Substituir a cópia da conta pelos dados deste computador?'))return;
    state.cloudBackup=await window.wndCloud.backupSync(choice);
    if(state.cloudBackup.restored)return reloadRestored();
    render();toast(state.cloudBackup.error||(state.cloudBackup.conflict?'Escolha qual cópia vale.':'Cópia na conta atualizada.'),state.cloudBackup.error?'error':'success');
  });
  if(action==='cloud-passphrase')return openPassphraseGate(state.cloudBackup?.locked||'unlock');
  if(action==='cloud-cancel'){state.cloudBusy=null;state.cloud=await window.wndCloud.cancel();render();return;}
  if(action==='cloud-delete-account')return withBusy(target,async()=>{
    if(!await confirmKito('Excluir sua conta do Kito? A conta e a cópia na nuvem são apagadas e não dá para recuperar. Os dados deste computador ficam.'))return;
    state.cloud=await window.wndCloud.deleteAccount();state.cloudBackup=null;render();toast('Conta excluída.');
  });
  if(action==='report-problem')return window.wndWindow?.reportProblem();
  if(action==='show-error-log')return withBusy(target,async()=>{if(!await window.wndWindow.showErrorLog())toast('Nenhum erro registrado até agora.');});
  if(action==='cloud-signout')return withBusy(target,async()=>{
    if(!await confirmKito('Sair da conta neste computador? Os dados daqui não são apagados.'))return;
    state.cloud=await window.wndCloud.signOut();render();toast('Você saiu da conta.');
  });
  if(action==='remove-sync-account')return withBusy(target,async()=>{
    if(!await confirmKito('Remover a conta? Os celulares conectados deixam de sincronizar. Os dados do computador não são apagados.'))return;
    state.sync=await api('/api/sync/remove',{});await load({forceRender:true});toast('Conta removida.');
  });
  if(action==='clear-ai-key')return withBusy(target,async()=>{
    if(!window.wndAssistant||!await confirmKito('Excluir a chave do Groq guardada neste computador?'))return;
    await window.wndAssistant.clearKey();
    closeDialog();await load();toast('Chave excluída.');
  });
  if(action==='cal-day'||action==='cal-month'){
    const step=Number(target.dataset.step);
    if(action==='cal-day'){state.calDay=target.dataset.day;state.calMonth=state.calDay.slice(0,7);}
    else{state.calMonth=step?window.kitoAgenda.addMonths(state.calMonth,step):localDay().slice(0,7);state.calDay=step?null:localDay();}
    render();
    main.querySelector(action==='cal-day'?`[data-day="${state.calDay}"]`:`[data-action="cal-month"][data-step="${target.dataset.step}"]`)?.focus({preventScroll:true});
    if(action==='cal-month')main.querySelector('.cal-grid')?.classList.add('cal-enter');
    return;
  }
  if(action==='edit-event')return addDialog('event-edit',state.hub.events.find(e=>String(e.id)===String(id)));
  if(action.startsWith('add-'))return addDialog(action.slice(4));
  if(action==='close-dialog')return closeDialog();
  if(action==='import-statement')return chooseStatement();
  if(action==='statement-invert')return withBusy(target,async()=>showStatementPreview(await api('/api/finance/statement',{content:statementContent,invert:target.checked}),target.dataset.name));
  if(action==='statement-similar')return withBusy(target,async()=>showStatementPreview(await api('/api/finance/statement',{content:statementContent,invert:target.dataset.invert==='true',skipSimilar:target.checked}),target.dataset.name));
  if(action==='statement-confirm')return withBusy(target,async()=>{
    const result=await api('/api/finance/statement',{content:statementContent,invert:target.dataset.invert==='true',skipSimilar:target.dataset.skip==='true',commit:true});
    statementContent='';closeDialog();await load();await showFinanceMonth(target.dataset.month);showStatementDone(result);
  });
  if(action==='statement-undo')return withBusy(target,async()=>{
    const {removed}=await api('/api/finance/statement/undo',{batch:target.dataset.batch});
    closeDialog();await load();await showFinanceMonth(state.financeMonth);toast(`Importação desfeita: ${plural(removed,'lançamento removido','lançamentos removidos')}.`);
  });
  if(action==='edit-space')return addDialog('space-edit');
  if(action==='delete-space')return withBusy(target,async()=>{
    const s=spaceForView();if(!s||!await confirmKito(`Excluir o espaço "${s.title}" e todos os blocos?`))return;
    await api(`/api/spaces/${s.id}/delete`,{});state.view='spaces';await load();navigate('spaces');toast('Espaço excluído.');
  });
  if(action==='delete-space-item')return withBusy(target,async()=>{
    if(!await confirmKito('Excluir este bloco?'))return;
    await api(`/api/spaces/${target.dataset.space}/items/${id}/delete`,{});await window.kitoMotion?.leave(target.closest('.space-block, article, li'));await load();toast('Bloco excluído.');
  });
  if(action==='history')return historyDialog();
  if(action==='run-details')return runDetailsDialog(target.dataset.id);
  if(action==='restart-onboarding')return window.kitoOnboarding?.open({restart:true});
  if(action==='last-auto-run'){
    const run=(state.activity?.runs||[]).find(r=>parseRunDetails(r)?.trigger==='auto');
    return run?runDetailsDialog(run.id):historyDialog();
  }
  if(action==='search-new-jobs'){
    if(target.disabled)return;
    target.disabled=true;target.classList.add('is-busy');
    const label=target.querySelector('span');const original=label?.textContent;
    // Etapas na ordem em que a busca as percorre.
    const stopPhases=window.kitoMotion?.phases(label,['Consultando fontes…','Fazendo a triagem…','Conferindo páginas…'],6000);
    state.searching=true;updateJobResults();
    try{
      const result=await api('/api/opportunities/search',{});
      state.searching=false;
      state.lastSearch=result;
      if(result.added)state.jobFilter='pending_review';
      await load({forceRender:true});
      searchResultDialog(result);
    }catch(error){
      if(/palavras?-chave|preferências/i.test(error.message)){
        if(await confirmKito(`${error.message} Abrir as preferências de vagas agora?`)){
          state.settingsSection='vagas';
          navigate('settings',true,false);
          main.querySelector('.job-preferences-panel')?.scrollIntoView({block:'start'});
          main.querySelector('.job-preferences-form textarea[name="keywords"]')?.focus({preventScroll:true});
        }
      }else toast(error.message,'error');
    }finally{
      stopPhases?.();
      if(state.searching){state.searching=false;updateJobResults();}
      const current=main.querySelector('[data-action="search-new-jobs"]');
      for(const el of new Set([target,current]))if(el){el.disabled=false;el.classList.remove('is-busy');const span=el.querySelector('span');if(span&&original)span.textContent=original;}
    }
    return;
  }
  if(action==='job-filter'){
    // Clicar de novo numa etapa do funil já ativa volta para "Todas".
    const funnelToggle=target.classList.contains('funnel-step')&&state.jobFilter===target.dataset.filter;
    state.jobFilter=funnelToggle?'all':target.dataset.filter;
    $$('.filter').forEach(el=>{const selected=el.dataset.filter===state.jobFilter;el.classList.toggle('selected',selected);el.setAttribute('aria-pressed',String(selected));});
    $$('.funnel-step').forEach(el=>{const selected=el.dataset.filter===state.jobFilter;el.classList.toggle('is-active',selected);el.setAttribute('aria-pressed',String(selected));});
    updateJobResults();
    if(!target.classList.contains('filter'))main.querySelector('.job-table')?.scrollIntoView({block:'nearest',behavior:'smooth'});
    return;
  }
  if(action==='follow-up')return followUpDialog(target.dataset.id);
  if(action==='letter-language')return withBusy(target,async()=>{
    const id=target.dataset.id,language=target.dataset.language;
    const name=language==='en'?'inglês':'português';
    if(!await confirmKito(`Trocar a apresentação por uma nova em ${name}? O texto atual, com suas edições, será substituído.`))return;
    await api(`/api/opportunities/${encodeURIComponent(id)}/letter`,{language});
    await load({forceRender:true});
    jobDetail(id);
    toast(`Apresentação gerada em ${name}. Revise antes de aprovar.`);
  });
  if(action==='snooze-follow-up')return withBusy(target,async()=>{
    await api(`/api/opportunities/${encodeURIComponent(target.dataset.id)}/snooze`,{days:3});
    await load({forceRender:true});
    toast('Combinado: lembro de novo em 3 dias.');
  });
  if(action==='compose'){
    const j=state.jobs.find(job=>job.id===target.dataset.id);if(!j)return;
    const follow=target.dataset.kind==='follow';
    const body=(follow?$('#follow-up-message').value:j.cover_letter||'').trim();
    const subject=(follow&&state.followSubject)||j.subject||j.title;
    navigator.clipboard.writeText(body).catch(()=>{});
    window.open(composeUrl(target.dataset.provider,j.recipient,subject,body),'_blank','noopener,noreferrer');
    return toast('Abri no seu e-mail. O texto também foi copiado: se faltar, cole com Ctrl+V.');
  }
  if(action==='open-resume-folder')return window.wndWindow.openResumeFolder();
  if(action==='send-manual')return withBusy(target,async()=>{
    await api(`/api/opportunities/${encodeURIComponent(target.dataset.id)}/manual`,{});
    closeDialog();await load();jobDetail(target.dataset.id);
  });
  if(action==='mark-applied')return withBusy(target,async()=>{
    await api(`/api/opportunities/${encodeURIComponent(target.dataset.id)}/applied`,{});
    closeDialog();
    await load({forceRender:true});
    toast('Candidatura marcada como enviada. Em 7 dias eu lembro de cobrar um retorno.');
  });
  if(action==='set-stage')return withBusy(target,async()=>{
    const id=target.dataset.id,stage=target.dataset.stage;
    await api(`/api/opportunities/${encodeURIComponent(id)}/stage`,{stage});
    await load({forceRender:true});
    jobDetail(id);
    toast(`Etapa: ${stageLabel(stage)}.`);
  });
  if(action==='copy-follow-up'){
    const area=$('#follow-up-message');
    try{await navigator.clipboard.writeText(area.value);toast('Texto copiado. Cole na mensagem para a empresa.');}
    catch{area.select();toast('Selecione e copie o texto (Ctrl+C).','error');}
    return;
  }
  if(action==='record-follow-up')return withBusy(target,async()=>{
    const id=target.dataset.id;
    await api(`/api/opportunities/${encodeURIComponent(id)}/follow-up`,{how:'elsewhere'});
    closeDialog();
    await load({forceRender:true});
    toast('Cobrança registrada. Se não houver resposta, lembro de novo em 7 dias.');
  });
  if(action==='send-follow-up')return withBusy(target,async()=>{
    const id=target.dataset.id;
    const message=$('#follow-up-message').value.trim();
    if(!message)throw Error('Escreva a mensagem antes de enviar.');
    if(!await confirmKito('Enviar esta cobrança pelo Gmail, como resposta na conversa com a empresa?'))return;
    await api(`/api/opportunities/${encodeURIComponent(id)}/follow-up`,{how:'email',message});
    closeDialog();
    await load({forceRender:true});
    toast('Cobrança enviada pelo Gmail.');
  });
  if(action==='bank-direction'){
    state.bankDirection=target.dataset.direction;
    $$('.bank-direction-filter',main).forEach(el=>{
      const selected=el.dataset.direction===state.bankDirection;
      el.classList.toggle('selected',selected);
      el.setAttribute('aria-pressed',String(selected));
    });
    updateBankResults();return;
  }
  if(action==='job-detail')return jobDetail(id);
  if(action==='delete-job')return withBusy(target,async()=>{
    const job=state.jobs.find(item=>item.id===id);
    if(!await confirmKito(`Excluir definitivamente ${job?.title||'esta vaga'}? Os detalhes e o histórico serão removidos. A vaga não será importada novamente pelo mesmo link.`))return;
    await api(`/api/opportunities/${id}/delete`,{});
    closeDialog();await load();toast('Vaga excluída.');
  });
  if(action==='refresh'){await withBusy(target,refreshAll);return;}
  if(action==='approve-job'||action==='reject-job')return withBusy(target,async()=>{
    if(action==='approve-job'){
      const job=state.jobs.find(item=>item.id===id);
      const form=$('[data-form="opportunity"]');
      const values=form?Object.fromEntries(new FormData(form)):{};
      const area=form?.querySelector('textarea[name="cover_letter"]'),gap=area&&LETTER_GAP.exec(area.value);
      if(gap){
        area.focus();area.setSelectionRange(gap.index,gap.index+gap[0].length);
        return toast('Troque o trecho entre colchetes pela sua experiência antes de aprovar.','error');
      }
      // Inscrição pelo site: a apresentação é copiada já no clique e a página abre depois de aprovada.
      const bySite=job&&job.channel!=='email'&&!job.requires_recipient_confirmation;
      const copied=bySite?Promise.resolve().then(()=>navigator.clipboard.writeText(values.cover_letter??job.cover_letter)).then(()=>true,()=>false):null;
      if(job?.channel==='email'||job?.requires_recipient_confirmation){
        // Envio por e-mail exige revisar destinatário e anexo; a confirmação vai junto com a edição.
        if(!await confirmEmailApplication(job,values))return;
        await api(`/api/opportunities/${id}/edit`,{...values,confirm_recipient:true});
      }else if(form)await api(`/api/opportunities/${id}/edit`,values);
      const response=await api(`/api/opportunities/${id}/approve`,{});
      let message=response.message||'Oportunidade aprovada.';
      if(bySite&&response.item?.status==='needs_action'){
        const page=String(job.application_url||'');
        if(/^https?:/i.test(page))window.open(page,'_blank','noopener,noreferrer');
        message=await copied?'Aprovada. Abri a inscrição e copiei sua apresentação: cole com Ctrl+V.':'Aprovada. Abri a inscrição; copie a apresentação nesta tela.';
      }
      toast(message,response.item?.status==='failed'?'error':undefined);
      closeDialog();await load();
      if(response.item?.status==='needs_action')jobDetail(id);
      return;
    }else{
      const job=state.jobs.find(item=>item.id===id);
      const message=job?.status==='approved'&&job.channel==='email'
        ?'Rejeitar esta vaga e retirar a candidatura da fila de envio?'
        :'Rejeitar esta oportunidade?';
      if(!await confirmKito(message))return;
      await api(`/api/opportunities/${id}/reject`,{});toast('Oportunidade rejeitada.');
    }
    closeDialog();await load();
  });
  if(action==='packet-job')return withBusy(target,async()=>{const r=await api(`/api/opportunities/${$('#dialog').dataset.jobId}/packet`,{});toast(`Pacote salvo em: ${r.item.folder}`);});
  if(action.startsWith('delete-'))return withBusy(target,async()=>{const event=action==='delete-event'&&state.hub.events.find(e=>String(e.id)===String(id));
    if(event&&event.repeat!=='none'){
      const day=state.calDay;
      const answer=await confirmKito(`"${event.title}" se repete. O que você quer excluir?`,{accept:`Só ${day.slice(8)}/${day.slice(5,7)}`,other:'Todos os dias'});
      if(!answer)return;
      await api(`/api/events/${id}/${answer==='other'?'delete':'skip'}`,{day});
      await load();return toast(answer==='other'?'Compromisso excluído.':'Dia excluído. Os outros continuam.');
    }
    if(!await confirmKito('Excluir este registro?'))return;const module=({ 'delete-event':'events','delete-task':'tasks','delete-routine':'routines','delete-transaction':'transactions','delete-shortcut':'shortcuts'})[action];await api(`/api/${module}/${id}/delete`,{});await window.kitoMotion?.leave(target.closest('.task-row, .transaction-row, .shortcut-card, article, li'));await load();toast('Registro excluído.');});
});
document.addEventListener('change',async e=>{
  if(e.target.matches?.('input[type="url"]')){
    const value=e.target.value.trim();
    if(value&&!/^[a-z][a-z0-9+.-]*:/i.test(value)&&/^[^\s/]+\.[a-z]{2,}/i.test(value))e.target.value=`https://${value}`;
  }
  if(e.target.id==='job-sort'){
    state.jobSort=e.target.value;
    try{localStorage.setItem('kito.jobSort',state.jobSort);}catch{}
    updateJobResults();
    return;
  }
  const t=e.target;
  if(t.id==='block-kind'){
    const urlField=$('.block-url-field');if(urlField){urlField.hidden=t.value!=='link';urlField.querySelector('input').required=t.value==='link';}return;
  }
  if(t.name==='type'&&t.closest('form[data-form="finance"],form[data-form="finance-edit"]')){
    const select=t.form.querySelector('#finance-category-select');
    if(select)select.innerHTML=categoryOptions(t.value,t.value==='income'?'Salário':'Alimentação');
    return;
  }
  if(!t.dataset.action)return;
  if(t.dataset.action==='toggle-finance-bill')return withBusy(t,async()=>{
    try{
      await api(`/api/finance/bills/${encodeURIComponent(t.dataset.id)}/paid`,{month:financeMonth(),paid:t.checked});
    }catch(error){t.checked=!t.checked;throw error;}
    await load();
  });
  if(t.dataset.action==='toggle-space-item')return withBusy(t,async()=>{
    await api(`/api/spaces/${t.dataset.space}/items/${t.dataset.id}/toggle`,{done:t.checked});await load();
  });
  if(t.dataset.action==='toggle-startup')return withBusy(t,async()=>{
    try {
      state.startup=await window.wndWindow.setStartup(t.checked);
      state.startupError='';
      toast(state.startup.enabled?'Inicialização com o Windows ativada.':'Inicialização com o Windows desativada.');
    } catch(error) {
      t.checked=Boolean(state.startup?.enabled);
      state.startupError=error.message;
      throw error;
    }
  });
  if(t.dataset.action==='toggle-task'||t.dataset.action==='toggle-routine'){
    // Resposta na hora (limite de Doherty); volta atrás se não der para salvar.
    const row=t.closest('.task-row');
    row?.classList.toggle('completed',t.checked);
    if(t.checked)window.kitoMotion?.pop(t);
    await withBusy(t,async()=>{
      const module=t.dataset.action==='toggle-task'?'tasks':'routines';
      const id=t.dataset.id;
      const done=t.checked;
      try{await api(`/api/${module}/${id}/toggle`,module==='tasks'?{done}:{done,day:localDay()});}
      catch(error){t.checked=!done;row?.classList.toggle('completed',!done);throw error;}
      await load();
      // Pico e fim: fechar o dia merece uma confirmação própria, sem festa.
      const finished=done&&(state.hub[module]||[]).length>0&&state.hub[module].every(item=>item.done);
      if(finished&&module==='routines')toast('Rotina de hoje completa.');
      if(module==='tasks'){
        toast(finished?'Tudo feito por hoje.':done?'Tarefa concluída.':'Tarefa reaberta.','success',{
          label:'Desfazer',
          onClick:async()=>{
            try {await api(`/api/tasks/${id}/toggle`,{done:!done});await load();toast('Alteração desfeita.');}
            catch(error){toast(error.message,'error');}
          }
        });
      }
    });
  }
  if(t.dataset.action==='toggle-automation'||t.dataset.action==='automation-time'){
    const payload=t.dataset.action==='automation-time'?{search_time:t.value}:{[t.dataset.key]:t.checked};
    if(payload.search_time!==undefined&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.search_time)){
      t.value=state.hub.automation?.search_time||'07:00';
      return toast('Informe um horário válido, por exemplo 07:00.','error');
    }
    return withBusy(t,async()=>{
      try{await api('/api/preferences/automation',payload);}
      catch(error){if(t.type==='checkbox')t.checked=!t.checked;else t.value=state.hub.automation?.search_time||'07:00';throw error;}
      await load({forceRender:true});
      const a=state.hub.automation;
      toast(payload.search_time?`Busca diária marcada para ${a.search_time}.`:
        t.dataset.key==='daily_search'?(a.daily_search?`Busca diária ligada às ${a.search_time}.`:'Busca diária desligada.'):
        t.dataset.key==='follow_up_reminders'?(a.follow_up_reminders?'Lembrete de cobrança ligado.':'Lembrete de cobrança desligado.'):
        (a.routine_reminders?'Lembretes da rotina ligados.':'Lembretes da rotina desligados.'));
    });
  }
  if(t.dataset.action==='toggle-module'){
    await withBusy(t,async()=>{const modules={...state.hub.modules,[t.dataset.moduleName]:t.checked};await api('/api/preferences/modules',modules);await load();toast('Preferências atualizadas.');});
  }
});
document.addEventListener('input',e=>{
  if(e.target.dataset.health)setHealthMeasure(e.target.dataset.health,Number(e.target.value));
  if(e.target.id==='assistant-question')state.assistant.draft=e.target.value;
  if(e.target.id==='job-search'){state.jobSearch=e.target.value;updateJobResults();}
  if(e.target.id==='bank-search'){state.bankSearch=e.target.value;updateBankResults();}
  if(e.target.id==='mail-search'){
    state.mailSearch=e.target.value;
    const caret=e.target.selectionStart;
    render();
    const input=$('#mail-search');
    input?.focus({preventScroll:true});
    input?.setSelectionRange(caret,caret);
  }
  if(e.target.name==='message'&&e.target.closest('[data-form="mail-reply"]'))state.mailDraft=e.target.value;
});
document.addEventListener('toggle',e=>{
  if(e.target.matches?.('details[data-bank-section]'))
    state.bankExpanded[e.target.dataset.bankSection]=e.target.open;
},true);
document.addEventListener('submit',async e=>{
  const form=e.target.closest('form[data-form]');if(!form)return;e.preventDefault();const submit=$('button[type="submit"]',form);
  if(form.dataset.form==='assistant')return askKito(new FormData(form).get('question'));
  if(form.dataset.form==='task-quick'){
    let title=String(new FormData(form).get('title')||'').trim(),due=null;
    const match=title.match(/\s+(hoje|amanh[ãa])$/i);
    if(match){
      const day=new Date();if(/^amanh/i.test(match[1]))day.setDate(day.getDate()+1);
      due=`${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;
      title=title.slice(0,match.index).trim();
    }
    if(!title)return;
    return withBusy(submit,async()=>{
      await api('/api/tasks',{title,due_date:due});
      await load();
      toast(due?`Tarefa criada para ${fmtDate(due)}.`:'Tarefa criada.');
      for(const wait of [0,150,400])setTimeout(()=>{const box=document.getElementById('task-quick-input');if(box&&(document.activeElement===document.body||document.activeElement===box))box.focus({preventScroll:true});},wait);
    });
  }
  await withBusy(submit,async()=>{
    const kind=form.dataset.form,values=Object.fromEntries(new FormData(form).entries());
    let destination=null;
    if(kind==='job-preferences'){
      const data=new FormData(form);
      for(const key of ['remote_only','exclude_senior','exclude_unpaid'])values[key]=data.has(key);
      values.min_score=Number(values.min_score);
      values.sources=JOB_SOURCES.map(([sourceId])=>sourceId).filter(sourceId=>data.has(`source_${sourceId}`));
      for(const key of Object.keys(values))if(key.startsWith('source_'))delete values[key];
      if(!values.sources.length)throw Error('Escolha pelo menos uma fonte de vagas.');
      await api('/api/preferences/jobs',values);
      await load();
      toast('Preferências de vagas atualizadas.');
      return;
    }else if(kind==='mail-configure'){
      await api('/api/mail/configure',{clientId:values.clientId,clientSecret:values.clientSecret});
      await refreshMail();
      toast('Credenciais do Gmail salvas com proteção do Windows.');
      return;
    }else if(kind==='mail-reply'){
      await api(`/api/mail/threads/${encodeURIComponent(form.dataset.id)}/reply`,{message:values.message});
      state.mailDraft='';
      await openMailThread(form.dataset.id);
      toast('Resposta enviada pelo Gmail.');
      return;
    }else if(kind==='bank-credentials'){
      if(!window.wndBank)throw Error('Salve as credenciais no aplicativo Windows.');
      await window.wndBank.saveCredentials(values.clientId,values.clientSecret);
      closeDialog();toast('Credenciais guardadas no Windows.');
    }else if(kind==='ai-key'){
      if(!window.wndAssistant)throw Error('Salve a chave no aplicativo Windows.');
      // O IPC do Electron prefixa o erro; mostramos só a mensagem do Kito.
      try{await window.wndAssistant.saveKey(values.key.trim());}
      catch(error){throw Error(error.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/,''));}
      closeDialog();await load();toast('IA conectada.');
    }else if(kind==='sync-account'){
      state.sync=await api('/api/sync/account',{email:values.email,password:values.password});
      closeDialog();await load({forceRender:true});toast('Conta criada. Entre com ela no app do celular.');
    }else if(kind==='bank-item'){
      await api('/api/banking/items',{itemId:values.itemId.trim()});
      closeDialog();toast('Conexão cadastrada. Agora sincronize os bancos.');
    }else if(kind==='bank-category'){
      await api(`/api/banking/transactions/${encodeURIComponent(form.dataset.id)}/category`,{category:values.category});
      closeDialog();toast('Categoria salva.');
    }else if(kind==='job'){
      const result=await api('/api/opportunities',values);
      if(!result.created)throw Error(result.dismissed?'Você já descartou esta vaga. Ela não será adicionada novamente.':'Esta vaga já está na sua lista.');
      state.jobFilter='all';state.jobSearch='';
      closeDialog();toast('Vaga adicionada para revisão.');
    }else if(kind==='opportunity'){await api(`/api/opportunities/${form.dataset.id}/edit`,values);closeDialog();toast('Alterações salvas.');}
    else if(kind==='space'){
      const created=await api('/api/spaces',values);destination=`space-${created.id}`;closeDialog();toast('Espaço criado.');
    }else if(kind==='space-edit'){
      await api(`/api/spaces/${spaceForView().id}/edit`,values);closeDialog();toast('Espaço atualizado.');
    }else if(kind==='space-item'){
      await api(`/api/spaces/${spaceForView().id}/items`,values);closeDialog();toast('Bloco adicionado.');
    }
    else if(kind==='event'||kind==='event-edit'){
      values.weekdays=new FormData(form).getAll('weekdays');
      await api(kind==='event'?'/api/events':`/api/events/${encodeURIComponent(form.dataset.id)}/edit`,values);
      if(kind==='event'){state.calDay=values.date;state.calMonth=values.date.slice(0,7);}
      closeDialog();toast(kind==='event'?'Compromisso marcado.':'Compromisso atualizado.');
    }
    else{
      const endpoint={task:'tasks',routine:'routines',finance:'transactions','finance-edit':`transactions/${encodeURIComponent(form.dataset.id||'')}/edit`,
        'finance-bill':'finance/bills','health-meal':'health/meals','health-sleep':'health/sleep',budget:'finance/budgets',shortcut:'shortcuts'}[kind];
      if(kind==='finance'||kind==='finance-edit'||kind==='finance-bill'||kind==='budget'){
        const normalized=values.amount.trim().replace(/\s|R\$/gi,'');
        const numeric=normalized.includes(',')?normalized.replace(/\./g,'').replace(',','.'):normalized;
        const cents=Math.round(Number(numeric)*100);
        if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Informe um valor válido, como 49,90.');
        values.amount_cents=cents;delete values.amount;
        if(kind==='finance-bill')values.repeat_monthly=values.repeat_monthly==='on';
        if(kind==='budget'){values.limit_cents=values.amount_cents;delete values.amount_cents;}
      }
      await api(`/api/${endpoint}`,values);closeDialog();
      toast(kind==='finance-edit'?'Lançamento atualizado.':kind==='budget'?'Orçamento salvo.':'Registro salvo.');
    }
    await load();
    if(destination)navigate(destination);
  });
});
$('#close-dialog').addEventListener('click',closeDialog);
dialogBackdrop.addEventListener('click',e=>{if(e.target===dialogBackdrop)closeDialog();});
document.addEventListener('keydown',e=>{
  if(dialogBackdrop.hidden)return;
  if(e.key==='Escape'){e.preventDefault();closeDialog();return;}
  if(e.key==='Tab'){
    const all=$$('button:not([disabled]),[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled])',$('#dialog')).filter(el=>!el.closest('[hidden]')&&!el.hidden);
    if(!all.length)return;
    const first=all[0],last=all.at(-1);
    if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
  }
});
$('#refresh').addEventListener('click',()=>withBusy($('#refresh'),refreshAll));
mobileMenu.addEventListener('click',()=>setMobileMenu(!document.body.classList.contains('sidebar-open'),{restoreFocus:true}));
mobileShade.addEventListener('click',()=>setMobileMenu(false,{restoreFocus:true}));
mobileQuery.addEventListener('change',()=>setMobileMenu(false));
document.addEventListener('keydown',event=>{
  if(!document.body.classList.contains('sidebar-open')||!dialogBackdrop.hidden)return;
  if(event.key==='Escape'){
    event.preventDefault();setMobileMenu(false,{restoreFocus:true});
  }else if(event.key==='Tab'){
    const links=$$('a[href],button:not([disabled])',sidebar).filter(el=>!el.closest('[hidden]'));
    if(!links.length)return;
    const first=links[0],last=links.at(-1);
    if(event.shiftKey&&(document.activeElement===first||!sidebar.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&(document.activeElement===last||!sidebar.contains(document.activeElement))){event.preventDefault();first.focus();}
  }
});
setMobileMenu(false);
window.addEventListener('hashchange',()=>navigate(location.hash.slice(1),false,true));
state.view=labels[location.hash.slice(1)]?location.hash.slice(1):'overview';
load().then(()=>{
  // load() já desenhou; zera para a entrada animada não ser cortada por este segundo desenho.
  lastRenderedView=null;
  navigate(state.view);
  window.kitoSplash?.finish();
  // Primeira vez: entrevista inicial (public/onboarding.js).
  // Primeiro a tela de entrada; depois, a entrevista (public/onboarding.js).
  openLoginGate(()=>{if(state.hub?.profile&&!state.hub.profile.onboarded)window.kitoOnboarding?.open();});
  refreshMail().catch(()=>{});
  refreshVisibleData().catch(()=>{});
}).catch(err=>{main.innerHTML=empty('Não foi possível abrir o Kito',escapeHTML(err.message));toast(err.message,'error');window.kitoSplash?.finish();});
function updatePCMetrics(){
  const p=state.pc;
  if(!p||state.view!=='pc')return;
  const values={
    'overview-memory':`${p.memory_percent??'—'}`,
    'mini-cpu':p.cpu_percent==null?'—':`${p.cpu_percent}%`,
    'mini-memory':p.memory_percent==null?'—':`${p.memory_percent}%`,
    'detail-cpu':p.cpu_percent==null?'Calculando...':`${p.cpu_percent}%`,
    'detail-memory':`${p.memory_percent??0}%`,
    'detail-uptime':uptime(p.uptime||0),
    'detail-ram-usage':`${formatBytes(p.memory_used)} de ${formatBytes(p.memory_total)}`,
    'detail-updated':fmtTime(p.updated_at)
  };
  for(const [key,value] of Object.entries(values)){
    const element=main.querySelector(`[data-pc-value="${key}"]`);
    if(!element)continue;
    if(key==='overview-memory'){
      // Preserve o <em> de unidade para manter a tipografia do resumo.
      element.firstChild.textContent=value;
      let unit=element.querySelector('em');
      if(!unit){unit=document.createElement('em');element.append(unit);}
      unit.textContent='%';
    }else if(element.textContent!==value)element.textContent=value;
  }
  const meters={
    'overview-memory':p.memory_percent,
    'mini-cpu':p.cpu_percent,
    'mini-memory':p.memory_percent,
    'detail-cpu':p.cpu_percent,
    'detail-memory':p.memory_percent
  };
  for(const [key,value] of Object.entries(meters)){
    const element=main.querySelector(`[data-pc-meter="${key}"]`);
    if(element)element.value=Number.isFinite(value)?value:0;
  }
}
let pcRequestInFlight=false;
async function refreshPCMetrics(){
  if(pcRequestInFlight||document.hidden||state.view!=='pc')return;
  pcRequestInFlight=true;
  try{state.pc=await api('/api/pc');updatePCMetrics();}catch{}finally{pcRequestInFlight=false;}
}
setInterval(refreshPCMetrics,15000);
