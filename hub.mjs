import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { dbPath, canonicalUrl } from './core.mjs';
import { BANK_CATEGORIES, bankInsights, classifyBankTransaction, transactionKind, financeOverview,
  categoryInfo, resolveCategoryName, standardExpenseCategory, standardIncomeCategory, monthOffset } from './bank-insights.mjs';
import './public/agenda.js';
import { parseStatement, entryKeys, isOwnMovement } from './statement-import.mjs';
import { DEFAULT_JOB_PREFERENCES, JOB_SOURCE_IDS, LEGACY_JOB_PREFERENCES, upgradeSources, validateJobPreferences } from './job-preferences.mjs';

const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS hub_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'normal', due_date TEXT, done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, completed_at TEXT
);
CREATE TABLE IF NOT EXISTS hub_routines (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, time TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hub_routine_days (
  routine_id INTEGER NOT NULL, day TEXT NOT NULL, completed_at TEXT NOT NULL,
  PRIMARY KEY(routine_id, day), FOREIGN KEY(routine_id) REFERENCES hub_routines(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS hub_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, description TEXT NOT NULL,
  type TEXT NOT NULL, amount_cents INTEGER NOT NULL, category TEXT NOT NULL DEFAULT 'Geral',
  occurred_on TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hub_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, date TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '', end_time TEXT NOT NULL DEFAULT '',
  repeat TEXT NOT NULL DEFAULT 'none', weekdays TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'blue', remind_min INTEGER NOT NULL DEFAULT -1,
  notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, skips TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS hub_shortcuts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL, url TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hub_preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hub_spaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hub_space_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES hub_spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('note','check','link')),
  title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hub_space_items_space ON hub_space_items(space_id, id);
CREATE TABLE IF NOT EXISTS bank_items (
  id TEXT PRIMARY KEY, institution TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'PENDING',
  consent_expires_at TEXT, last_synced_at TEXT, last_error TEXT
);
CREATE TABLE IF NOT EXISTS bank_accounts (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES bank_items(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT NOT NULL, subtype TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'BRL', balance_cents INTEGER, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bank_accounts_item ON bank_accounts(item_id);
CREATE TABLE IF NOT EXISTS bank_transactions (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  description TEXT NOT NULL, amount_cents INTEGER NOT NULL, occurred_on TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bank_tx_date ON bank_transactions(occurred_on DESC, id DESC);
CREATE TABLE IF NOT EXISTS bank_category_overrides (
  transaction_id TEXT PRIMARY KEY, category TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS finance_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT, description TEXT NOT NULL, amount_cents INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT 'Outras', due_on TEXT NOT NULL,
  repeat_monthly INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS finance_bill_payments (
  bill_id INTEGER NOT NULL REFERENCES finance_bills(id) ON DELETE CASCADE,
  month TEXT NOT NULL, paid_at TEXT NOT NULL, PRIMARY KEY(bill_id, month)
);
CREATE TABLE IF NOT EXISTS finance_budgets (
  category TEXT PRIMARY KEY, limit_cents INTEGER NOT NULL CHECK(limit_cents > 0), updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hub_transactions_date ON hub_transactions(occurred_on DESC, id DESC);
CREATE TABLE IF NOT EXISTS hub_health_weights (day TEXT PRIMARY KEY, grams INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hub_health_meals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, time TEXT NOT NULL, title TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hub_health_sleep (day TEXT PRIMARY KEY, bed TEXT NOT NULL, wake TEXT NOT NULL);
`);
db.exec('PRAGMA foreign_keys=ON');
// Dias apagados de um compromisso que se repete.
if (!db.prepare('PRAGMA table_info(hub_events)').all().some(column => column.name === 'skips')) {
  db.exec("ALTER TABLE hub_events ADD COLUMN skips TEXT NOT NULL DEFAULT ''");
}
if (!db.prepare('PRAGMA table_info(bank_items)').all().some(column => column.name === 'source_updated_at')) {
  db.exec('ALTER TABLE bank_items ADD COLUMN source_updated_at TEXT');
}

// Lançamentos vindos de extrato: a chave evita repetir; o lote permite desfazer a importação.
for (const column of ['source_key','import_batch']) {
  if (!db.prepare('PRAGMA table_info(hub_transactions)').all().some(row => row.name === column)) {
    db.exec(`ALTER TABLE hub_transactions ADD COLUMN ${column} TEXT`);
  }
}

const ISO = () => new Date().toISOString();
const str = (v, max=300) => String(v ?? '').trim().slice(0, max);
const validDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(`${s}T12:00:00Z`));
const validMonth = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const requireText = (v,name,max=200) => { const s=str(v,max); if(!s)throw Error(`${name} obrigatório.`);return s; };
const idNum = (id) => {const n=Number(id);if(!Number.isSafeInteger(n)||n<1)throw Error('Identificador inválido.');return n;};
const changes = (query,...args) => {const r=db.prepare(query).run(...args);if(!r.changes)throw Error('Registro inexistente.');return r;};
const DEFAULT_OVERVIEW_LAYOUT = Object.freeze({main:['jobs','tasks'],aside:['routine','finance','pc']});
const OVERVIEW_CARDS = ['jobs','tasks','routine','finance','pc'];

function validateOverviewLayout(value) {
  if(!value || typeof value!=='object' || Array.isArray(value) ||
     Object.keys(value).sort().join(',')!=='aside,main' ||
     !Array.isArray(value.main) || !Array.isArray(value.aside)) throw Error('Disposição inválida.');
  const cards=[...value.main,...value.aside];
  if(cards.length!==OVERVIEW_CARDS.length || new Set(cards).size!==OVERVIEW_CARDS.length ||
     cards.some(key=>!OVERVIEW_CARDS.includes(key))) throw Error('A disposição deve conter os cinco cards, sem repetições.');
  return {main:[...value.main],aside:[...value.aside]};
}

export function getOverviewLayout(){
  const stored=db.prepare("SELECT value FROM hub_preferences WHERE key='overview_layout'").get()?.value;
  if(!stored)return {main:[...DEFAULT_OVERVIEW_LAYOUT.main],aside:[...DEFAULT_OVERVIEW_LAYOUT.aside]};
  try{return validateOverviewLayout(JSON.parse(stored));}catch{return {main:[...DEFAULT_OVERVIEW_LAYOUT.main],aside:[...DEFAULT_OVERVIEW_LAYOUT.aside]};}
}
export function setOverviewLayout(value){
  const layout=validateOverviewLayout(value);
  db.prepare("INSERT INTO hub_preferences(key,value) VALUES('overview_layout',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(layout));
  return layout;
}

function storedJobPreferences() {
  const stored=db.prepare("SELECT value FROM hub_preferences WHERE key='job_preferences'").get()?.value;
  if (!stored) return null;
  let preferences;
  try { preferences = validateJobPreferences(JSON.parse(stored)); } catch { return null; /* versões antigas ou dados inválidos */ }
  const upgraded = upgradeSources(preferences);
  return upgraded ? saveJobPreferences(upgraded) : preferences;
}
function saveJobPreferences(preferences) {
  db.prepare("INSERT INTO hub_preferences(key,value) VALUES('job_preferences',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(JSON.stringify(preferences));
  return preferences;
}

export function getJobPreferences() {
  const stored=storedJobPreferences();
  if (stored) return stored;
  // Migração única. O filtro antigo (com termos e cidades do autor) só vale para um
  // perfil legado real, identificado pelo aplicativo Windows (KITO_LEGACY_PROFILE=1).
  // Bancos novos ou de outras pessoas começam sempre com os padrões neutros.
  const legacyProfile=process.env.KITO_LEGACY_PROFILE==='1' &&
    Boolean(db.prepare('SELECT 1 FROM opportunities LIMIT 1').get());
  return saveJobPreferences(validateJobPreferences({ ...(legacyProfile ? LEGACY_JOB_PREFERENCES : DEFAULT_JOB_PREFERENCES) }));
}

export function setJobPreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Preferências de vagas inválidas.');
  // Mescla com o que já está salvo: um formulário sem os campos opcionais novos
  // (portfólio, resumo, fontes) não apaga valores definidos antes.
  const next={ ...(storedJobPreferences() || {}), ...value };
  // Quem salva a lista de fontes já viu todas as opções disponíveis nesta versão.
  if (value.sources !== undefined) next.known_sources=[...JOB_SOURCE_IDS];
  return saveJobPreferences(validateJobPreferences(next));
}

// Automação em segundo plano (executada pelo aplicativo Windows, ver automation.mjs).
const DEFAULT_AUTOMATION=Object.freeze({ daily_search:true, search_time:'07:00', routine_reminders:true, follow_up_reminders:true });
const TIME=/^([01]\d|2[0-3]):[0-5]\d$/;
function readPreference(key, fallback) {
  const stored=db.prepare('SELECT value FROM hub_preferences WHERE key=?').get(key)?.value;
  if (!stored) return fallback;
  try { return JSON.parse(stored); } catch { return fallback; }
}
function writePreference(key, value) {
  db.prepare('INSERT INTO hub_preferences(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
  return value;
}
export function getAutomation() {
  const stored=readPreference('automation', {});
  const result={ ...DEFAULT_AUTOMATION };
  if (typeof stored?.daily_search==='boolean') result.daily_search=stored.daily_search;
  for (const key of ['routine_reminders','follow_up_reminders']) if (typeof stored?.[key]==='boolean') result[key]=stored[key];
  if (typeof stored?.search_time==='string' && TIME.test(stored.search_time)) result.search_time=stored.search_time;
  return result;
}
export function setAutomation(value) {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('Configuração de automação inválida.');
  const next=getAutomation();
  for (const key of ['daily_search','routine_reminders','follow_up_reminders']) {
    if (value[key]===undefined) continue;
    if (typeof value[key]!=='boolean') throw Error(`Campo ${key} deve ser verdadeiro ou falso.`);
    next[key]=value[key];
  }
  if (value.search_time!==undefined) {
    if (typeof value.search_time!=='string' || !TIME.test(value.search_time)) throw Error('Horário da busca inválido. Use HH:MM.');
    next.search_time=value.search_time;
  }
  return writePreference('automation', next);
}
export function getAutomationState() {
  const state=readPreference('automation_state', {});
  return state && typeof state==='object' && !Array.isArray(state) ? state : {};
}
export function patchAutomationState(patch) {
  return writePreference('automation_state', { ...getAutomationState(), ...patch });
}
// Perfil e entrevista inicial (onboarding).
export function getProfile() {
  const stored=readPreference('profile', null);
  if (stored && typeof stored==='object' && !Array.isArray(stored)) {
    return { name: str(stored.name, 60), onboarded: Boolean(stored.onboarded_at) };
  }
  // Quem já usa o Kito (tem áreas, rotina, tarefas ou vagas) não é obrigado a passar pela entrevista.
  const prefs=storedJobPreferences();
  const hasData=Boolean(prefs?.keywords) ||
    Boolean(db.prepare('SELECT 1 FROM hub_routines LIMIT 1').get()) ||
    Boolean(db.prepare('SELECT 1 FROM hub_tasks LIMIT 1').get()) ||
    Boolean(db.prepare('SELECT 1 FROM opportunities LIMIT 1').get());
  return { name: '', onboarded: hasData };
}

const ONBOARDING_JOB_FIELDS=['keywords','localities','remote_only','exclude_senior','portfolio_url','profile_summary','profile_summary_en'];
export function completeOnboarding(data) {
  if (!data || typeof data!=='object' || Array.isArray(data)) throw Error('Respostas inválidas.');
  const name=str(data.name, 60);
  if (data.skip===true) {
    writePreference('profile', { name, onboarded_at: ISO() });
    return { profile: getProfile(), routines_added: 0 };
  }
  // Valida tudo antes de gravar: ou a entrevista inteira entra, ou nada muda.
  const jobInput=data.job && typeof data.job==='object' && !Array.isArray(data.job) ? data.job : {};
  const picked=Object.fromEntries(ONBOARDING_JOB_FIELDS.filter(key => jobInput[key]!==undefined).map(key => [key, jobInput[key]]));
  const job=validateJobPreferences({ ...getJobPreferences(), ...picked });
  const routines=Array.isArray(data.routines) ? data.routines : [];
  if (routines.length>12) throw Error('Escolha até 12 atividades.');
  const cleanRoutines=routines.map(item => {
    const title=requireText(item?.title,'Atividade',200);
    const time=str(item?.time,5);
    if (time && !TIME.test(time)) throw Error(`Horário inválido em "${title}".`);
    return { title, time };
  });
  const automationInput=data.automation && typeof data.automation==='object' ? data.automation : {};
  const automation={ ...getAutomation() };
  for (const key of ['daily_search','routine_reminders']) {
    if (automationInput[key]===undefined) continue;
    if (typeof automationInput[key]!=='boolean') throw Error(`Campo ${key} deve ser verdadeiro ou falso.`);
    automation[key]=automationInput[key];
  }
  if (automationInput.search_time!==undefined) {
    if (typeof automationInput.search_time!=='string' || !TIME.test(automationInput.search_time)) throw Error('Horário da busca inválido. Use HH:MM.');
    automation.search_time=automationInput.search_time;
  }
  const existing=new Set(db.prepare('SELECT title FROM hub_routines').all().map(row => row.title.toLocaleLowerCase('pt-BR')));
  let added=0;
  db.exec('BEGIN');
  try {
    saveJobPreferences(job);
    writePreference('automation', automation);
    for (const routine of cleanRoutines) {
      // Refazer a entrevista não duplica atividades que já existem.
      if (existing.has(routine.title.toLocaleLowerCase('pt-BR'))) continue;
      existing.add(routine.title.toLocaleLowerCase('pt-BR'));
      db.prepare('INSERT INTO hub_routines(title,time,created_at) VALUES(?,?,?)').run(routine.title, routine.time, ISO());
      added++;
    }
    writePreference('profile', { name, onboarded_at: ISO() });
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return { profile: getProfile(), routines_added: added };
}

// ── Calendário ──
export const EVENT_COLORS = ['blue','purple','pink','red','orange','green','teal','gray'];
const EVENT_REPEATS = ['none','weekly','monthly','yearly'];
const EVENT_REMINDERS = [-1,0,10,30,60,120];
// Data que existe de verdade: "2026-02-31" não passa.
const calendarDay = value => validDate(value) && new Date(`${value}T12:00:00Z`).toISOString().startsWith(value);

function eventFields(d){
  const title=requireText(d?.title,'Compromisso',120);
  if(!calendarDay(d.date))throw Error('Data inválida.');
  const time=str(d.time,5),end=str(d.end_time,5);
  if((time&&!TIME.test(time))||(end&&!TIME.test(end)))throw Error('Horário inválido.');
  if(end&&(!time||end<=time))throw Error('O término precisa ser depois do início.');
  const repeat=EVENT_REPEATS.includes(d.repeat)?d.repeat:'none';
  const weekdays=repeat==='weekly'
    ?[...new Set([d.weekdays??[]].flat().join(',').split(',').filter(day=>/^[0-6]$/.test(day)))].sort().join(',')
    :'';
  const color=EVENT_COLORS.includes(d.color)?d.color:'blue';
  const remind=d.remind_min===''||d.remind_min==null?-1:Number(d.remind_min);
  if(!EVENT_REMINDERS.includes(remind))throw Error('Aviso inválido.');
  return [title,d.date,time,end,repeat,weekdays,color,remind,str(d.notes,2000)];
}
export function addEvent(d){
  const r=db.prepare('INSERT INTO hub_events(title,date,time,end_time,repeat,weekdays,color,remind_min,notes,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(...eventFields(d),ISO());
  return {id:Number(r.lastInsertRowid)};
}
export function editEvent(id,d){
  changes('UPDATE hub_events SET title=?,date=?,time=?,end_time=?,repeat=?,weekdays=?,color=?,remind_min=?,notes=? WHERE id=?',...eventFields(d),idNum(id));
  return {ok:true};
}
export function deleteEvent(id){changes('DELETE FROM hub_events WHERE id=?',idNum(id));return {ok:true};}
// Tira um dia só de um compromisso que se repete; os outros continuam.
export function skipEvent(id,d){
  const event=db.prepare('SELECT * FROM hub_events WHERE id=?').get(idNum(id));
  const day=d?.day;
  if(!event||event.repeat==='none'||!calendarDay(day)||!globalThis.kitoAgenda.eventDays(event,day,day).length)
    throw Error('Este compromisso não acontece nesse dia.');
  changes('UPDATE hub_events SET skips=? WHERE id=?',[...String(event.skips||'').split(',').filter(Boolean),day].sort().join(','),event.id);
  return {ok:true};
}
export function listEvents(){return db.prepare('SELECT * FROM hub_events ORDER BY date, time, id').all();}
export function eventsBetween(from,to){
  if(!calendarDay(from)||!calendarDay(to))throw Error('Data inválida.');
  return globalThis.kitoAgenda.occurrences(listEvents(),from,to);
}

export function routinesForDay(day) {
  if(!validDate(day)) throw Error('Data inválida.');
  return db.prepare('SELECT r.id,r.title,r.time, CASE WHEN d.day IS NULL THEN 0 ELSE 1 END AS done FROM hub_routines r LEFT JOIN hub_routine_days d ON d.routine_id=r.id AND d.day=? ORDER BY r.time, r.id').all(day);
}

export function getHub(day) {
  if(!validDate(day)) throw Error('Data inválida.');
  const tasks=db.prepare('SELECT * FROM hub_tasks ORDER BY done ASC, CASE priority WHEN \'high\' THEN 0 WHEN \'normal\' THEN 1 ELSE 2 END, due_date IS NULL, due_date, id DESC').all();
  const routines=db.prepare('SELECT r.*, CASE WHEN d.day IS NULL THEN 0 ELSE 1 END AS done FROM hub_routines r LEFT JOIN hub_routine_days d ON d.routine_id=r.id AND d.day=? ORDER BY r.time, r.id').all(day);
  const transactions=db.prepare('SELECT * FROM hub_transactions ORDER BY occurred_on DESC,id DESC LIMIT 300').all().map(annotateTransaction);
  const shortcuts=db.prepare('SELECT * FROM hub_shortcuts ORDER BY id DESC').all();
  const spaces=db.prepare('SELECT * FROM hub_spaces ORDER BY id DESC').all();
  const allItems=db.prepare('SELECT * FROM hub_space_items ORDER BY id DESC').all();
  for(const space of spaces)space.items=allItems.filter(item=>item.space_id===space.id);
  const monthly=day.slice(0,7);
  const sums=db.prepare('SELECT type,COALESCE(SUM(amount_cents),0) AS amount FROM hub_transactions WHERE occurred_on LIKE ? GROUP BY type').all(`${monthly}%`);
  const income=sums.find(x=>x.type==='income')?.amount||0, expense=sums.find(x=>x.type==='expense')?.amount||0;
  // Preferência salva antes de um módulo novo existir não o desliga.
  const modules={calendar:true,finance:true,routine:true,tasks:true,pc:true,shortcuts:true,health:true,...readPreference('modules',{})};
  const health=getHealth(day);
  const automation={...getAutomation(),last_search:getAutomationState().last_search||null};
  const events=listEvents();
  const calendar_bills=db.prepare('SELECT * FROM finance_bills ORDER BY due_on, id').all();
  const bill_payments=db.prepare('SELECT bill_id,month FROM finance_bill_payments').all();
  return {events,calendar_bills,bill_payments,tasks,routines,transactions,shortcuts,spaces,modules,health,job_preferences:getJobPreferences(),automation,profile:getProfile(),overview_layout:getOverviewLayout(),finance:{income,expense,balance:income-expense,month:monthly}};
}

export function addSpace(d){
  const title=requireText(d?.title,'Nome do espaço',100);
  const r=db.prepare('INSERT INTO hub_spaces(title,description,created_at) VALUES(?,?,?)').run(title,str(d.description,800),ISO());
  return {id:Number(r.lastInsertRowid)};
}
export function editSpace(id,d){
  const title=requireText(d?.title,'Nome do espaço',100);
  changes('UPDATE hub_spaces SET title=?,description=? WHERE id=?',title,str(d.description,800),idNum(id));
  return {ok:true};
}
export function deleteSpace(id){changes('DELETE FROM hub_spaces WHERE id=?',idNum(id));return {ok:true};}
export function addSpaceItem(id,d){
  const spaceId=idNum(id);
  if(!db.prepare('SELECT id FROM hub_spaces WHERE id=?').get(spaceId))throw Error('Espaço não encontrado.');
  const kind=d?.kind;
  if(!['note','check','link'].includes(kind))throw Error('Tipo de bloco inválido.');
  const title=requireText(d?.title,'Título',180);
  const content=str(d.content,12000);
  const url=kind==='link'?canonicalUrl(d.url):'';
  const r=db.prepare('INSERT INTO hub_space_items(space_id,kind,title,content,url,created_at) VALUES(?,?,?,?,?,?)').run(spaceId,kind,title,content,url,ISO());
  return {id:Number(r.lastInsertRowid)};
}
export function toggleSpaceItem(id,itemId,done){
  changes("UPDATE hub_space_items SET done=? WHERE id=? AND space_id=? AND kind='check'",done?1:0,idNum(itemId),idNum(id));
  return {ok:true};
}
export function deleteSpaceItem(id,itemId){
  changes('DELETE FROM hub_space_items WHERE id=? AND space_id=?',idNum(itemId),idNum(id));return {ok:true};
}

export function addTask(d) {
  const title=requireText(d.title,'Título'),priority=['low','normal','high'].includes(d.priority)?d.priority:'normal';
  if(d.due_date && !validDate(d.due_date))throw Error('Data inválida.');
  const r=db.prepare('INSERT INTO hub_tasks(title,notes,priority,due_date,created_at) VALUES(?,?,?,?,?)').run(title,str(d.notes,4000),priority,d.due_date||null,ISO());
  return {id:Number(r.lastInsertRowid)};
}
export function toggleTask(id,done){
  changes('UPDATE hub_tasks SET done=?,completed_at=? WHERE id=?',done?1:0,done?ISO():null,idNum(id));return {ok:true};
}
export function deleteTask(id){changes('DELETE FROM hub_tasks WHERE id=?',idNum(id));return {ok:true};}

export function addRoutine(d) {
  const title=requireText(d.title,'Atividade');const time=str(d.time,5);
  if(time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Horário inválido.');
  const r=db.prepare('INSERT INTO hub_routines(title,time,created_at) VALUES(?,?,?)').run(title,time,ISO());return {id:Number(r.lastInsertRowid)};
}
export function routineDay(id,day,done){
  const n=idNum(id);if(!validDate(day))throw Error('Data inválida.');
  if(!db.prepare('SELECT id FROM hub_routines WHERE id=?').get(n))throw Error('Atividade inexistente.');
  if(done)db.prepare('INSERT OR IGNORE INTO hub_routine_days(routine_id,day,completed_at) VALUES(?,?,?)').run(n,day,ISO());
  else db.prepare('DELETE FROM hub_routine_days WHERE routine_id=? AND day=?').run(n,day);
  return {ok:true};
}
export function deleteRoutine(id){changes('DELETE FROM hub_routines WHERE id=?',idNum(id));return {ok:true};}

// Categorias livres antigas continuam gravadas como texto. A leitura acrescenta a
// categoria padrão equivalente e o ícone, sem alterar o texto original.
function annotateTransaction(row){
  const standard=row.type==='income'?standardIncomeCategory(row.category,row.description):standardExpenseCategory(row.category,row.description);
  const info=categoryInfo(standard);
  return {...row,category_standard:info.name,category_icon:info.icon,category_tone:info.tone,category_color:info.color};
}
function transactionFields(d){
  if(!d || typeof d!=='object' || Array.isArray(d))throw Error('Lançamento inválido.');
  const description=requireText(d.description,'Descrição');
  if(!['income','expense'].includes(d.type))throw Error('Tipo inválido.');
  const amount=Number(d.amount_cents);
  if(!Number.isSafeInteger(amount)||amount<=0||amount>100000000000)throw Error('Valor inválido.');
  if(!validDate(d.occurred_on))throw Error('Data inválida.');
  // Nome padrão ou chave de ícone são gravados no nome padrão; texto livre é preservado.
  const raw=str(d.category,90);
  const resolved=resolveCategoryName(raw);
  const category=resolved?resolved:(raw||'Geral');
  return {description,type:d.type,amount,category,occurred_on:d.occurred_on};
}
export function addTransaction(d){
  const f=transactionFields(d);
  const r=db.prepare('INSERT INTO hub_transactions(description,type,amount_cents,category,occurred_on,created_at) VALUES(?,?,?,?,?,?)').run(f.description,f.type,f.amount,f.category,f.occurred_on,ISO());return {id:Number(r.lastInsertRowid)};
}
export function editTransaction(id,d){
  const f=transactionFields(d);
  changes('UPDATE hub_transactions SET description=?,type=?,amount_cents=?,category=?,occurred_on=? WHERE id=?',f.description,f.type,f.amount,f.category,f.occurred_on,idNum(id));
  return {ok:true,transaction:annotateTransaction(db.prepare('SELECT * FROM hub_transactions WHERE id=?').get(idNum(id)))};
}
export function deleteTransaction(id){changes('DELETE FROM hub_transactions WHERE id=?',idNum(id));return {ok:true};}

// Primeiro devolve a prévia; só grava quando `commit` é verdadeiro.
export function importStatement(data) {
  if (!data || typeof data.content !== 'string' || !data.content) throw Error('Escolha o arquivo do extrato.');
  const statement = parseStatement(Buffer.from(data.content, 'base64'));
  // Em algumas faturas de cartão o gasto vem positivo; a pessoa pode inverter na prévia.
  const invert = typeof data.invert === 'boolean' ? data.invert : statement.card && statement.format === 'csv';
  const keys = entryKeys(statement);
  const known = db.prepare('SELECT 1 FROM hub_transactions WHERE source_key=?');
  let duplicates = 0, own = 0, future = 0, similar = 0;
  const fresh = [];
  // Data local de hoje: parcela ou agendamento ainda não aconteceu.
  const today = new Date().toLocaleDateString('sv-SE');
  // Mesmo dia, tipo e valor de um lançamento já gravado (ex.: o mesmo período em OFX e depois em CSV).
  const skipSimilar = data.skipSimilar !== false;
  const count = db.prepare('SELECT COUNT(*) AS total FROM hub_transactions WHERE occurred_on=? AND type=? AND amount_cents=?');
  const sameAs = new Map();
  const slot = entry => {
    const cents = invert ? -entry.cents : entry.cents;
    return [entry.date, cents < 0 ? 'expense' : 'income', Math.abs(cents)];
  };
  // Os já importados com a mesma chave ocupam o próprio lugar antes de procurar parecidos.
  statement.entries.forEach((entry, index) => {
    const key = slot(entry), id = key.join(':');
    if (!sameAs.has(id)) sameAs.set(id, count.get(...key).total);
    if (known.get(keys[index])) sameAs.set(id, sameAs.get(id) - 1);
  });
  statement.entries.forEach((entry, index) => {
    const cents = invert ? -entry.cents : entry.cents;
    if (isOwnMovement(entry.description, { card: statement.card, cents })) own++;
    else if (known.get(keys[index])) duplicates++;
    else if (entry.date > today) future++;
    else {
      const id = slot(entry).join(':');
      if (sameAs.get(id) > 0) {
        sameAs.set(id, sameAs.get(id) - 1);
        similar++;
        if (skipSimilar) return;
      }
      const type = cents < 0 ? 'expense' : 'income';
      const description = str(entry.description, 200);
      fresh.push({ description, type, amount_cents: Math.abs(cents), occurred_on: entry.date, key: keys[index],
        category: type === 'income' ? standardIncomeCategory('', description) : standardExpenseCategory('', description) });
    }
  });
  const sum = type => fresh.filter(row => row.type === type).reduce((total, row) => total + row.amount_cents, 0);
  const dates = fresh.map(row => row.occurred_on).sort();
  const summary = { format: statement.format, invert, total: statement.entries.length, fresh: fresh.length, duplicates, own, future, similar, skipSimilar,
    incomeCents: sum('income'), expenseCents: sum('expense'), from: dates[0] || null, to: dates.at(-1) || null,
    sample: fresh.slice(0, 8).map(({ key, ...row }) => row) };
  if (data.commit !== true || !fresh.length) return summary;
  const batch = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const insert = db.prepare('INSERT INTO hub_transactions(description,type,amount_cents,category,occurred_on,created_at,source_key,import_batch) VALUES(?,?,?,?,?,?,?,?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of fresh) insert.run(row.description, row.type, row.amount_cents, row.category, row.occurred_on, ISO(), row.key, batch);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return { ...summary, batch };
}
export function undoStatementImport(batch) {
  const id = str(batch, 40);
  if (!id) throw Error('Importação inexistente.');
  return { removed: Number(changes('DELETE FROM hub_transactions WHERE import_batch=?', id).changes) };
}

export function addFinanceBill(data) {
  const description = requireText(data.description, 'Descrição');
  const amount = Number(data.amount_cents);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100000000000) throw Error('Valor inválido.');
  if (!validDate(data.due_on)) throw Error('Vencimento inválido.');
  const category = str(data.category, 90) || 'Outras';
  const result = db.prepare(`INSERT INTO finance_bills(description,amount_cents,category,due_on,repeat_monthly,created_at)
    VALUES(?,?,?,?,?,?)`).run(description, amount, category, data.due_on, data.repeat_monthly === true ? 1 : 0, ISO());
  return { id: Number(result.lastInsertRowid) };
}

export function getFinanceBills(month) {
  if (!validMonth(month)) throw Error('Mês inválido.');
  const rows = db.prepare(`SELECT b.*, p.paid_at FROM finance_bills b
    LEFT JOIN finance_bill_payments p ON p.bill_id=b.id AND p.month=?
    WHERE (b.repeat_monthly=1 AND substr(b.due_on,1,7)<=?) OR substr(b.due_on,1,7)=?
    ORDER BY b.due_on, b.id`).all(month, month, month);
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const bills = rows.map(row => ({ ...row,
    due_on: row.repeat_monthly ? `${month}-${String(Math.min(Number(row.due_on.slice(8)), lastDay)).padStart(2, '0')}` : row.due_on,
    paid: !!row.paid_at
  }));
  return { month, bills, owedCents: bills.filter(row => !row.paid).reduce((sum, row) => sum + row.amount_cents, 0),
    paidCents: bills.filter(row => row.paid).reduce((sum, row) => sum + row.amount_cents, 0) };
}

export function setFinanceBillPaid(id, month, paid) {
  const n = idNum(id);
  if (!validMonth(month) || !getFinanceBills(month).bills.some(row => row.id === n)) throw Error('Conta ou mês inválido.');
  if (paid === true) db.prepare(`INSERT OR IGNORE INTO finance_bill_payments(bill_id,month,paid_at) VALUES(?,?,?)`).run(n, month, ISO());
  else if (paid === false) db.prepare('DELETE FROM finance_bill_payments WHERE bill_id=? AND month=?').run(n, month);
  else throw Error('Estado de pagamento inválido.');
  return { ok: true };
}

export function deleteFinanceBill(id) { changes('DELETE FROM finance_bills WHERE id=?', idNum(id)); return { ok: true }; }

const bankId = value => {
  const id = String(value ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) throw Error('Informe um itemId válido (UUID) do Pluggy.');
  return id;
};

export function addBankItem(value) {
  const id = bankId(value);
  db.prepare('INSERT OR IGNORE INTO bank_items(id) VALUES(?)').run(id);
  return { id };
}

export function removeBankItem(value) {
  changes('DELETE FROM bank_items WHERE id=?', bankId(value));
  return { ok: true };
}

export function getBanking(month = new Date().toISOString().slice(0, 7)) {
  if (!validMonth(month)) throw Error('Mês inválido.');
  const items = db.prepare(`SELECT i.*, (SELECT MAX(t.occurred_on) FROM bank_transactions t
    JOIN bank_accounts a ON a.id=t.account_id WHERE a.item_id=i.id) AS latest_transaction_on
    FROM bank_items i ORDER BY institution, id`).all();
  const accounts = db.prepare('SELECT * FROM bank_accounts ORDER BY name, id').all();
  const allTransactions = bankTransactionRows();
  const insights = bankInsights(allTransactions, month);
  const transactions = allTransactions.slice(0, 200).map(t => ({ ...t,
    category_label: classifyBankTransaction(t), movement_kind: transactionKind(t)
  }));
  const bankAccounts = accounts.filter(a => a.type === 'BANK');
  const brlAccounts = bankAccounts.filter(a => a.currency === 'BRL');
  const balanceComplete = items.length > 0 && items.every(i => i.last_synced_at && !i.last_error) &&
    bankAccounts.length > 0 && bankAccounts.length === brlAccounts.length &&
    brlAccounts.every(a => a.balance_cents !== null);
  const balanceCents = balanceComplete
    ? brlAccounts.reduce((total, a) => total + a.balance_cents, 0) : null;
  return { items, accounts, transactions, balanceCents, insights, bills: getFinanceBills(month) };
}

function bankTransactionRows(since = null) {
  return db.prepare(`SELECT t.*, o.category AS category_override,
    a.name AS account_name, a.currency, a.type AS account_type, i.institution
    FROM bank_transactions t JOIN bank_accounts a ON a.id=t.account_id
    JOIN bank_items i ON i.id=a.item_id
    LEFT JOIN bank_category_overrides o ON o.transaction_id=t.id
    ${since ? 'WHERE t.occurred_on>=?' : ''}
    ORDER BY t.occurred_on DESC,t.id DESC`).all(...(since ? [since] : []));
}

const STALE_BANK_MS = 24 * 3600000;
function bankStatus(now = Date.now()) {
  const items = db.prepare('SELECT id,institution,last_synced_at,source_updated_at,last_error FROM bank_items ORDER BY institution,id').all();
  const synced = items.map(item => Date.parse(item.last_synced_at)).filter(Number.isFinite);
  const errors = items.filter(item => item.last_error).length;
  const neverSynced = items.filter(item => !item.last_synced_at).length;
  const oldest = synced.length ? Math.min(...synced) : null;
  const stale = items.length > 0 && (errors > 0 || neverSynced > 0 || oldest === null || now - oldest > STALE_BANK_MS);
  return {
    connected: items.length,
    lastSyncedAt: oldest === null ? null : new Date(oldest).toISOString(),
    stale,
    staleReason: !items.length ? null : errors ? 'error' : neverSynced ? 'never_synced' : stale ? 'outdated' : null,
    itemsWithError: errors
  };
}

// Junta lançamentos manuais e bancos. A janela de 7 meses cobre comparação,
// médias de 6 meses e o histórico; recorrências usam até 180 dias de dados importados.
const localMonth = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
export function getFinanceOverview(month = localMonth(), { configured = false, now = new Date() } = {}) {
  if (!validMonth(month)) throw Error('Mês inválido.');
  const since = `${monthOffset(month, -6)}-01`;
  const until = `${monthOffset(month, 1)}-01`;
  const manual = db.prepare('SELECT * FROM hub_transactions WHERE occurred_on>=? AND occurred_on<? ORDER BY occurred_on,id').all(since, until);
  const bank = bankTransactionRows(since).filter(row => row.occurred_on < until);
  const budgets = db.prepare('SELECT category,limit_cents FROM finance_budgets ORDER BY category').all();
  return financeOverview({ month, manual, bank, bills: getFinanceBills(month), budgets,
    bankStatus: { configured: Boolean(configured), ...bankStatus(now.getTime()) }, now });
}

const budgetCategory = value => {
  const name = resolveCategoryName(value);
  if (!name || !BANK_CATEGORIES.concat('Transferências').includes(name)) throw Error('Categoria de despesa inválida.');
  return name;
};
export function setFinanceBudget(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Orçamento inválido.');
  const category = budgetCategory(data.category);
  const limit = Number(data.limit_cents);
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > 100000000000) throw Error('Limite inválido.');
  db.prepare(`INSERT INTO finance_budgets(category,limit_cents,updated_at) VALUES(?,?,?)
    ON CONFLICT(category) DO UPDATE SET limit_cents=excluded.limit_cents,updated_at=excluded.updated_at`).run(category, limit, ISO());
  return { category, limit_cents: limit };
}
export function deleteFinanceBudget(value) {
  changes('DELETE FROM finance_budgets WHERE category=?', budgetCategory(value));
  return { ok: true };
}
export function getFinanceBudgets() {
  return db.prepare('SELECT category,limit_cents,updated_at FROM finance_budgets ORDER BY category').all()
    .map(row => ({ ...row, ...(({ name, kind, ...info }) => info)(categoryInfo(row.category)) }));
}

export function setBankCategory(id, category) {
  if (typeof id !== 'string' || !id || id.length > 240 ||
      !db.prepare('SELECT id FROM bank_transactions WHERE id=?').get(id)) throw Error('Movimentação inexistente.');
  if (typeof category === 'string' && category) category = resolveCategoryName(category) ?? category;
  if (category === '') db.prepare('DELETE FROM bank_category_overrides WHERE transaction_id=?').run(id);
  else {
    if (![...BANK_CATEGORIES, 'Transferências'].includes(category)) throw Error('Categoria inválida.');
    db.prepare(`INSERT INTO bank_category_overrides(transaction_id,category) VALUES(?,?)
      ON CONFLICT(transaction_id) DO UPDATE SET category=excluded.category`).run(id, category);
  }
  return { ok: true };
}

export function markBankError(value, message) {
  db.prepare('UPDATE bank_items SET last_error=? WHERE id=?').run(str(message, 200), bankId(value));
}

export function saveBankSync(value, item, accountsWithTransactions) {
  const itemId = bankId(value);
  if (!item || typeof item !== 'object' || !Array.isArray(accountsWithTransactions)) throw Error('Dados bancários inválidos.');
  const now = ISO();
  const cents = amount => typeof amount === 'number' && Number.isFinite(amount) &&
    Number.isSafeInteger(Math.round(amount * 100)) ? Math.round(amount * 100) : null;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`UPDATE bank_items SET institution=?,status=?,consent_expires_at=?,last_synced_at=?,
      source_updated_at=?,last_error=NULL WHERE id=?`)
      .run(str(item.connector?.name || item.connector?.institutionName || 'Instituição', 120),
        str(item.status || 'UNKNOWN', 50), item.consentExpiresAt || null, now,
        item.lastUpdatedAt && !Number.isNaN(Date.parse(item.lastUpdatedAt)) ? new Date(item.lastUpdatedAt).toISOString() : null, itemId);
    const upsertAccount = db.prepare(`INSERT INTO bank_accounts(id,item_id,name,type,subtype,currency,balance_cents,updated_at)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET item_id=excluded.item_id,name=excluded.name,
      type=excluded.type,subtype=excluded.subtype,currency=excluded.currency,balance_cents=excluded.balance_cents,updated_at=excluded.updated_at`);
    const upsertTransaction = db.prepare(`INSERT INTO bank_transactions(id,account_id,description,amount_cents,occurred_on,type,status,category,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET description=excluded.description,
      amount_cents=excluded.amount_cents,occurred_on=excluded.occurred_on,type=excluded.type,
      status=excluded.status,category=excluded.category,updated_at=excluded.updated_at`);
    for (const {account, transactions} of accountsWithTransactions) {
      const accountId = String(account?.id || '');
      if (!accountId || account.itemId !== itemId || !Array.isArray(transactions)) throw Error('Conta inválida retornada pelo Pluggy.');
      upsertAccount.run(accountId, itemId, str(account.marketingName || account.name || 'Conta', 160),
        str(account.type, 24), str(account.subtype, 60), str(account.currencyCode || 'BRL', 8), cents(account.balance), now);
      // Uma resposta parcial da instituição não deve apagar transações já importadas.
      for (const transaction of transactions) {
        if (!transaction?.id || transaction.accountId !== accountId ||
            !validDate(transaction.date?.slice(0, 10)) || cents(transaction.amount) === null) {
          throw Error('Movimentação inválida retornada pelo Pluggy.');
        }
        upsertTransaction.run(String(transaction.id), accountId,
          str(transaction.description || 'Movimentação', 240), cents(transaction.amount),
          transaction.date.slice(0, 10), str(transaction.type, 30), str(transaction.status, 30),
          str(transaction.category || '', 120), now);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function addShortcut(d){
  const label=requireText(d.label,'Nome');const url=canonicalUrl(d.url);
  if(db.prepare('SELECT 1 FROM hub_shortcuts WHERE url=?').get(url))throw Error('Esse atalho já existe.');
  const r=db.prepare('INSERT INTO hub_shortcuts(label,url,created_at) VALUES(?,?,?)').run(label,url,ISO());return {id:Number(r.lastInsertRowid)};
}
export function deleteShortcut(id){changes('DELETE FROM hub_shortcuts WHERE id=?',idNum(id));return {ok:true};}

// ── Saúde ── medidas, refeições e sono; ficam só neste computador.
const realDay=value=>validDate(value)&&value<=new Date(Date.now()+86400000).toISOString().slice(0,10);
function healthDay(value){if(!realDay(value))throw Error('Data inválida.');return value;}
function healthTime(value){if(!TIME.test(String(value||'')))throw Error('Horário inválido.');return value;}

export function getHealth(day){
  return {
    height_cm:readPreference('health_height_cm',null),
    weights:db.prepare('SELECT day,grams FROM hub_health_weights ORDER BY day DESC LIMIT 60').all().reverse(),
    meals:db.prepare('SELECT id,day,time,title FROM hub_health_meals WHERE day=? ORDER BY time,id').all(day),
    sleep:db.prepare('SELECT day,bed,wake FROM hub_health_sleep ORDER BY day DESC LIMIT 1').get()||null,
    nights:db.prepare('SELECT day,bed,wake FROM hub_health_sleep WHERE day<=? AND day>date(?,\'-7 day\') ORDER BY day').all(day,day)
  };
}
export function setHealthMeasures(d){
  const day=healthDay(d?.day), height=Number(d.height_cm), grams=Number(d.weight_g);
  if(!Number.isInteger(height)||height<100||height>250)throw Error('Informe uma altura entre 100 e 250 cm.');
  if(!Number.isInteger(grams)||grams<30000||grams>300000)throw Error('Informe um peso entre 30 e 300 kg.');
  writePreference('health_height_cm',height);
  db.prepare('INSERT INTO hub_health_weights(day,grams) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET grams=excluded.grams').run(day,grams);
  return {ok:true};
}
export function addHealthMeal(d){
  const day=healthDay(d?.day), time=healthTime(d.time), title=requireText(d.title,'Refeição');
  return {id:Number(db.prepare('INSERT INTO hub_health_meals(day,time,title) VALUES(?,?,?)').run(day,time,title).lastInsertRowid)};
}
export function deleteHealthMeal(id){changes('DELETE FROM hub_health_meals WHERE id=?',idNum(id));return {ok:true};}
// O dia é o de acordar: dormir às 23:00 e acordar às 06:30 é uma noite só.
export function setHealthSleep(d){
  const day=healthDay(d?.day), bed=healthTime(d.bed), wake=healthTime(d.wake);
  if(bed===wake)throw Error('Os horários de dormir e acordar são iguais.');
  db.prepare('INSERT INTO hub_health_sleep(day,bed,wake) VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET bed=excluded.bed,wake=excluded.wake').run(day,bed,wake);
  return {ok:true};
}

export function setModules(d){
  const allowed=['calendar','finance','routine','tasks','pc','shortcuts','health'];
  if(!d || typeof d!=='object'||Array.isArray(d))throw Error('Preferências inválidas.');
  const next=Object.fromEntries(allowed.map(k=>[k,d[k]!==false]));
  db.prepare("INSERT INTO hub_preferences(key,value) VALUES('modules',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(next));return next;
}

let previousCpu = null;
function cpuUsage(){
  const current=os.cpus();
  const total=current.reduce((n,c)=>n+Object.values(c.times).reduce((a,b)=>a+b,0),0);
  const idle=current.reduce((n,c)=>n+c.times.idle,0);
  let usage=null;
  if(previousCpu && total>previousCpu.total)usage=Math.max(0,Math.min(100,Math.round((1-(idle-previousCpu.idle)/(total-previousCpu.total))*100)));
  previousCpu={total,idle};return usage;
}
export function getPc(){
  const cpus=os.cpus();const total=os.totalmem(),free=os.freemem();
  return {platform:os.platform(),release:os.release(),hostname:os.hostname(),cpu:cpus[0]?.model||'Não identificado',cores:cpus.length,cpu_percent:cpuUsage(),memory_total:total,memory_used:total-free,memory_percent:Math.round((1-free/total)*100),uptime:Math.floor(os.uptime()),updated_at:ISO()};
}
export function closeHub(){db.close();}
