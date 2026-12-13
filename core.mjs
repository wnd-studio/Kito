import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync, existsSync, copyFileSync, writeFileSync, realpathSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename, extname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

export const root = dirname(fileURLToPath(import.meta.url));
export const dbPath = process.env.VAGAS_DB_PATH || join(root, 'data', 'vagas.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL, title TEXT NOT NULL, source TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL UNIQUE, application_url TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '', contract_type TEXT NOT NULL DEFAULT '', compensation TEXT NOT NULL DEFAULT '',
  requirements TEXT NOT NULL DEFAULT '', match_reason TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', verified_at TEXT, verification_notes TEXT NOT NULL DEFAULT '',
  deadline TEXT, channel TEXT NOT NULL DEFAULT 'manual', recipient TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '', cover_letter TEXT NOT NULL DEFAULT '',
  resume_path TEXT NOT NULL DEFAULT '', resume_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_review', notified_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  decided_at TEXT, submitted_at TEXT, submission_ref TEXT, last_error TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, opportunity_id TEXT,
  created_at TEXT NOT NULL, type TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, started_at TEXT NOT NULL,
  ended_at TEXT, found INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running', notes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS mail_links (
  opportunity_id TEXT PRIMARY KEY REFERENCES opportunities(id),
  thread_id TEXT NOT NULL UNIQUE,
  sent_message_id TEXT NOT NULL,
  last_notified_message_id TEXT NOT NULL,
  linked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS job_alerts (
  opportunity_id TEXT PRIMARY KEY REFERENCES opportunities(id),
  message_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK(state IN ('sending','sent','failed')),
  gmail_message_id TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dismissed_opportunities (
  source_url TEXT PRIMARY KEY,
  signature TEXT NOT NULL DEFAULT '',
  dismissed_at TEXT NOT NULL
);`);
if (!db.prepare('PRAGMA table_info(opportunities)').all().some(column => column.name === 'match_score')) {
  db.exec('ALTER TABLE opportunities ADD COLUMN match_score INTEGER');
}
if (!db.prepare('PRAGMA table_info(mail_links)').all().some(column => column.name === 'last_read_message_id')) {
  db.exec("ALTER TABLE mail_links ADD COLUMN last_read_message_id TEXT NOT NULL DEFAULT ''");
}
if (!db.prepare('PRAGMA table_info(opportunities)').all().some(column => column.name === 'outgoing_message_id')) {
  db.exec("ALTER TABLE opportunities ADD COLUMN outgoing_message_id TEXT NOT NULL DEFAULT ''");
}
if (!db.prepare('PRAGMA table_info(opportunities)').all().some(column => column.name === 'desktop_notified_at')) {
  db.exec('ALTER TABLE opportunities ADD COLUMN desktop_notified_at TEXT');
}
// Destinatários vindos de importação precisam de confirmação explícita do usuário.
if (!db.prepare('PRAGMA table_info(opportunities)').all().some(column => column.name === 'recipient_confirmed')) {
  db.exec('ALTER TABLE opportunities ADD COLUMN recipient_confirmed INTEGER NOT NULL DEFAULT 0');
}

// Funil depois do envio: etapa da candidatura e cobrança de retorno.
for (const [column, definition] of [
  ['stage', "TEXT NOT NULL DEFAULT ''"], ['stage_at', 'TEXT'],
  ['follow_up_at', 'TEXT'], ['follow_ups', 'INTEGER NOT NULL DEFAULT 0'],
  ['last_follow_up_at', 'TEXT'], ['follow_up_notified_at', 'TEXT']
]) {
  if (!db.prepare('PRAGMA table_info(opportunities)').all().some(c => c.name === column)) {
    db.exec(`ALTER TABLE opportunities ADD COLUMN ${column} ${definition}`);
  }
}
// Diagnóstico de cada busca (por que vagas ficaram de fora), em JSON.
if (!db.prepare('PRAGMA table_info(runs)').all().some(column => column.name === 'details')) {
  db.exec("ALTER TABLE runs ADD COLUMN details TEXT NOT NULL DEFAULT ''");
}
// Destaques da triagem (por que a vaga combina) guardados em JSON próprio.
if (!db.prepare('PRAGMA table_info(opportunities)').all().some(column => column.name === 'match_highlights')) {
  db.exec("ALTER TABLE opportunities ADD COLUMN match_highlights TEXT NOT NULL DEFAULT ''");
}
function serializeHighlights(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return '';
  const clean = key => (Array.isArray(input[key]) ? input[key] : [])
    .filter(entry => typeof entry === 'string' && entry.trim())
    .map(entry => entry.trim().slice(0, 120)).slice(0, 12);
  const highlights = clean('highlights'), matched_keywords = clean('matched_keywords');
  return highlights.length || matched_keywords.length ? JSON.stringify({ highlights, matched_keywords }) : '';
}

const RESUME_TYPES = new Set(['.pdf', '.doc', '.docx']);
// Currículos só podem ser anexados ou copiados a partir desta pasta.
// Assim, uma vaga importada não consegue apontar para outro arquivo do computador.
export function resumeFolder() {
  const folder = resolve(process.env.KITO_RESUME_DIR || join(homedir(), 'Documents', 'Kito', 'Curriculos'));
  try { mkdirSync(folder, { recursive: true }); } catch { /* a validação abaixo informa o problema */ }
  return folder;
}
export function resolveResumePath(raw) {
  const value = String(raw ?? '').trim();
  if (!value) throw Error('Informe o arquivo do currículo.');
  const folder = resumeFolder();
  const candidate = isAbsolute(value) ? resolve(value) : resolve(folder, value);
  if (!RESUME_TYPES.has(extname(candidate).toLowerCase())) throw Error('O currículo precisa ser um PDF, DOC ou DOCX.');
  if (!existsSync(candidate)) throw Error(`Currículo não encontrado. Coloque o arquivo na pasta ${folder}.`);
  let real, realFolder;
  try { real = realpathSync(candidate); realFolder = realpathSync(folder); }
  catch { throw Error(`Não foi possível acessar o currículo. Use um arquivo da pasta ${folder}.`); }
  const inside = relative(realFolder, real);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) {
    throw Error(`Por segurança, o currículo precisa estar na pasta ${folder}.`);
  }
  if (!statSync(real).isFile()) throw Error('O currículo indicado não é um arquivo.');
  return real;
}

const now = () => new Date().toISOString();
const val = (v, limit = 10000) => String(v ?? '').trim().slice(0, limit);
const validStatus = new Set(['pending_review','approved','submitting','rejected','submitted','needs_action','failed']);
const validChannels = new Set(['email','form','manual']);
const changes = new Set(['cover_letter','subject','recipient','resume_path','resume_notes','match_reason']);
const normalized = value => val(value, 200).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();
const opportunitySignature = (company, title, location) =>
  [company, title, location].map(normalized).join('|');

export function canonicalUrl(raw) {
  const url = new URL(String(raw));
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw Error('Link deve ser HTTP ou HTTPS.');
  if (url.username || url.password || !url.hostname || ['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname.toLowerCase())) throw Error('Link público inválido.');
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$)/i.test(key)) url.searchParams.delete(key);
  }
  return url.toString().replace(/\/$/, '');
}
const event = (id, type, detail='') => db.prepare('INSERT INTO events (opportunity_id,created_at,type,detail) VALUES (?,?,?,?)').run(id, now(), type, val(detail,2000));
export function list({status='',search=''}={}) {
  let sql = 'SELECT * FROM opportunities WHERE 1=1';
  const args = [];
  if (status && validStatus.has(status)) { sql += ' AND status=?'; args.push(status); }
  if (search) {sql += ' AND (company LIKE ? OR title LIKE ? OR source LIKE ?)'; args.push(...Array(3).fill('%'+val(search,100)+'%'));}
  sql += ` ORDER BY CASE status WHEN 'pending_review' THEN 0 WHEN 'approved' THEN 1 WHEN 'submitting' THEN 2 WHEN 'needs_action' THEN 3 WHEN 'failed' THEN 4 ELSE 5 END, COALESCE(match_score,-1) DESC, created_at DESC LIMIT 300`;
  return db.prepare(sql).all(...args);
}
export function get(id) {return db.prepare('SELECT * FROM opportunities WHERE id=?').get(id) || null;}
export function stats() {return db.prepare('SELECT status, COUNT(*) AS count FROM opportunities GROUP BY status').all();}
export function recentEvents(limit=60) {return db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(Math.min(100,Math.max(1,Number(limit)||60)));}
export function recentRuns() {return db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 20').all();}

// Vaga já registrada, descartada há pouco ou igual a outra recente. Só leitura: a busca usa
// antes de gastar as vagas de conferência; ingest repete a checagem na hora de gravar.
export function findExisting(data) {
  const company = val(data.company, 200), title=val(data.title, 200);
  const source_url=canonicalUrl(data.source_url);
  const id=createHash('sha256').update(source_url).digest('hex').slice(0,20);
  if (get(id)) return {id,created:false};
  const location = val(data.location, 150);
  const signature = opportunitySignature(company, title, location);
  const dismissed = db.prepare(`SELECT source_url FROM dismissed_opportunities
    WHERE source_url=? OR (signature=? AND dismissed_at>=?) LIMIT 1`).get(
      source_url, signature, new Date(Date.now() - 90 * 86400000).toISOString());
  if (dismissed) return {id,created:false,dismissed:true};
  // A mesma vaga pode aparecer no LinkedIn, em redes sociais e no site oficial.
  // Compara campos completos para não confundir posições distintas de uma empresa.
  if (normalized(company) !== 'confidencial' && normalized(company) !== 'empresa confidencial' && location) {
    const matches = db.prepare('SELECT id,company,title,location FROM opportunities WHERE created_at >= ?')
      .all(new Date(Date.now() - 90 * 86400000).toISOString());
    const duplicate = matches.find(row => normalized(row.company) === normalized(company)
      && normalized(row.title) === normalized(title)
      && normalized(row.location) === normalized(location));
    if (duplicate) return {id:duplicate.id,created:false,duplicate_type:'cross_source'};
  }
  return null;
}

export function ingest(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Oportunidade inválida.');
  const company = val(data.company, 200), title=val(data.title, 200);
  if (!company || !title) throw Error('Empresa e cargo são obrigatórios.');
  const source_url=canonicalUrl(data.source_url);
  const application_url=canonicalUrl(data.application_url || source_url);
  const existing = findExisting(data);
  if (existing) return existing;
  const id=createHash('sha256').update(source_url).digest('hex').slice(0,20);
  const location = val(data.location, 150);
  const signature = opportunitySignature(company, title, location);
  const matchScore = data.match_score == null ? null : Number(data.match_score);
  if (matchScore !== null && (!Number.isInteger(matchScore) || matchScore < 0 || matchScore > 100)) {
    throw Error('Pontuação de aderência deve ser um inteiro entre 0 e 100.');
  }
  const channel=validChannels.has(data.channel)?data.channel:'manual';
  const verified_at=data.verification?.status==='verified' && val(data.verification?.notes) && !isNaN(Date.parse(data.verification?.checked_at)) ? new Date(data.verification.checked_at).toISOString():null;
  if (data.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(data.deadline)) throw Error('Prazo deve ser AAAA-MM-DD.');
  const at=now();
  // Importações e o cadastro manual nunca definem anexo: só o usuário escolhe o
  // currículo pela edição. O destinatário importado fica pendente de confirmação.
  data = { ...data, resume_path: '' };
  db.prepare(`INSERT INTO opportunities
    (id,company,title,source,source_url,application_url,location,contract_type,compensation,requirements,match_reason,description,verified_at,verification_notes,deadline,channel,recipient,subject,cover_letter,resume_path,resume_notes,created_at,updated_at,match_score,match_highlights)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id,company,title,val(data.source,150),source_url,application_url,location,val(data.contract_type,100),val(data.compensation,200),
      val(data.requirements),val(data.match_reason),val(data.description),verified_at,val(data.verification?.notes,2000),data.deadline||null,channel,
      val(data.recipient,320),val(data.subject,300),val(data.cover_letter,16000),val(data.resume_path,1000),val(data.resume_notes,2000),at,at,matchScore,serializeHighlights(data.match_highlights));
  event(id, 'imported', `Origem: ${val(data.source,150) || 'não informada'}`);
  return {id,created:true};
}

export function edit(id, fields) {
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  if (item.status!=='pending_review') throw Error('Candidatura decidida. Conteúdo bloqueado.');
  const entries=Object.entries(fields||{}).filter(([k])=>changes.has(k));
  const confirm=fields?.confirm_recipient===true;
  if (!entries.length && !confirm) throw Error('Nenhuma alteração válida.');
  const prepared=entries.map(([key,value])=>{
    if (key==='recipient' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw Error('E-mail do destinatário inválido.');
    // Currículos salvos antes da pasta dedicada continuam editáveis: o caminho
    // inalterado só é validado na aprovação e no envio.
    if (key==='resume_path') {
      const raw=val(value,1000);
      if (!raw) return [key,''];
      if (raw===item.resume_path) return [key,item.resume_path];
      return [key,resolveResumePath(raw)];
    }
    return [key, val(value, key==='cover_letter'?16000:2000)];
  });
  let confirmed=Boolean(item.recipient_confirmed);
  const recipientEntry=prepared.find(([key])=>key==='recipient');
  // Digitar outro destinatário é uma confirmação do usuário; manter o importado exige confirm_recipient.
  if (recipientEntry && recipientEntry[1]!==item.recipient) confirmed=Boolean(recipientEntry[1]);
  const finalRecipient=recipientEntry?recipientEntry[1]:item.recipient;
  if (confirm) {
    if (!finalRecipient) throw Error('Informe o destinatário antes de confirmar.');
    confirmed=true;
  }
  if (!finalRecipient) confirmed=false;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const [key,value] of prepared) db.prepare(`UPDATE opportunities SET ${key}=?,updated_at=? WHERE id=?`).run(value,now(),id);
    db.prepare('UPDATE opportunities SET recipient_confirmed=?,updated_at=? WHERE id=?').run(confirmed?1:0,now(),id);
    db.exec('COMMIT');
  } catch(error) { db.exec('ROLLBACK'); throw error; }
  event(id,'edited',[...prepared.map(([k])=>k),...(confirm?['recipient_confirmed']:[])].join(', '));
  return get(id);
}

export function decide(id, decision) {
  if (!['approved','rejected'].includes(decision)) throw Error('Decisão inválida.');
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  const rejectableStatuses=['pending_review','approved','needs_action','failed'];
  const allowedStatuses=decision==='rejected'?rejectableStatuses:['pending_review'];
  if (!allowedStatuses.includes(item.status)) {
    if (decision==='rejected' && ['submitting','submitted'].includes(item.status)) {
      throw Error('Não é possível rejeitar uma candidatura em processamento ou já enviada.');
    }
    throw Error('Esta oportunidade já recebeu uma decisão.');
  }
  if (decision==='approved') {
    if (!item.verified_at) throw Error('Verifique a vaga e registre evidência antes de aprovar.');
    if (!item.cover_letter.trim()) throw Error('Escreva a apresentação antes de aprovar.');
    // Lembretes deixados por coverLetter (application-prep.mjs) nunca podem ser enviados.
    if (/\[(Write a sentence or two|Descreva aqui)/.test(item.cover_letter)) throw Error('Complete o trecho entre colchetes da apresentação antes de aprovar.');
    if (item.deadline && item.deadline < new Date().toISOString().slice(0,10)) throw Error('Prazo expirado.');
    if (item.channel==='email' && (!item.recipient || !item.subject)) throw Error('Informe destinatário e assunto para envio por e-mail.');
    if (item.channel==='email' && !item.recipient_confirmed) throw Error('Confirme o destinatário e o anexo antes de aprovar o envio por e-mail.');
    if (item.channel==='email' && item.resume_path) resolveResumePath(item.resume_path);
  }
  const updated=db.prepare('UPDATE opportunities SET status=?,decided_at=?,updated_at=? WHERE id=? AND status=?')
    .run(decision,now(),now(),id,item.status);
  if (!updated.changes) throw Error('O estado da oportunidade mudou. Atualize a lista e tente novamente.');
  const detail=decision==='approved'
    ? `Canal: ${item.channel}; Destinatário: ${item.recipient || 'nenhum'}`
    : item.status==='pending_review'?'Rejeitada pelo usuário':`Rejeitada pelo usuário antes do envio (estado anterior: ${item.status}).`;
  event(id, decision, detail);
  return get(id);
}

export function deleteOpportunity(id) {
  const item = get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  if (['submitting', 'submitted'].includes(item.status)) {
    throw Error('Não é possível excluir uma candidatura em processamento ou já enviada.');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = get(id);
    if (!current || ['submitting', 'submitted'].includes(current.status)) {
      throw Error('O estado da candidatura mudou. Atualize a lista.');
    }
    const alert = db.prepare('SELECT state FROM job_alerts WHERE opportunity_id=?').get(id);
    if (alert?.state === 'sending') {
      throw Error('Há um aviso de e-mail pendente de confirmação. Aguarde a conciliação.');
    }
    db.prepare('INSERT OR REPLACE INTO dismissed_opportunities (source_url,signature,dismissed_at) VALUES (?,?,?)')
      .run(current.source_url, opportunitySignature(current.company,current.title,current.location),now());
    db.prepare('DELETE FROM mail_links WHERE opportunity_id=?').run(id);
    db.prepare('DELETE FROM job_alerts WHERE opportunity_id=?').run(id);
    db.prepare('DELETE FROM events WHERE opportunity_id=?').run(id);
    const result = db.prepare('DELETE FROM opportunities WHERE id=?').run(id);
    if (result.changes !== 1) throw Error('A vaga foi alterada. Atualize a lista.');
    db.exec('COMMIT');
    return {deleted:true,id};
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// Reserva uma candidatura aprovada para um único processamento externo.
// Se o agente cair depois do envio, o estado permanece em processamento:
// exige conciliação antes de uma nova tentativa e evita reenvio acidental.
export function claimSubmission(id, outgoingMessageId = '') {
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  if (item.status!=='approved') throw Error('Candidatura já está em processamento ou ainda não foi aprovada.');
  if (!item.verified_at) throw Error('Vaga sem verificação registrada.');
  if (item.deadline && item.deadline < new Date().toISOString().slice(0,10)) throw Error('Prazo da vaga expirado. Revise antes de qualquer envio.');
  if (outgoingMessageId && !/^<wnd\.[a-f0-9]{20}\.[a-f0-9]{16}@wnd\.net\.br>$/.test(outgoingMessageId)) {
    throw Error('Identificador da mensagem de candidatura inválido.');
  }
  const updated=db.prepare("UPDATE opportunities SET status='submitting',outgoing_message_id=?,updated_at=? WHERE id=? AND status='approved'")
    .run(outgoingMessageId,now(),id);
  if (!updated.changes) throw Error('Candidatura reservada por outro processo.');
  event(id,'submission_claimed',`Canal: ${item.channel}; envio ainda não confirmado.`);
  return get(id);
}

export function transition(id, status, evidence) {
  if (!['submitted','needs_action','failed'].includes(status)) throw Error('Transição inválida.');
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  if (!['approved','submitting','needs_action','failed'].includes(item.status)) throw Error('Envio só pode ocorrer após aprovação individual.');
  if (status==='submitted' && item.status!=='submitting') throw Error('Reserve a candidatura com claim antes de registrar envio confirmado.');
  if (status==='submitted' && (!val(evidence) || val(evidence).length<8)) throw Error('Informe confirmação verificável do envio (link ou referência).');
  if (status!=='submitted' && !val(evidence)) throw Error('Informe o motivo ou passo pendente.');
  db.prepare('UPDATE opportunities SET status=?,submitted_at=?,submission_ref=?,last_error=?,updated_at=? WHERE id=?').run(
    status,status==='submitted'?now():item.submitted_at,status==='submitted'?val(evidence,2000):item.submission_ref,
    status==='submitted'?null:val(evidence,2000),now(),id);
  event(id,status,val(evidence,2000));return get(id);
}
// ───── Funil e cobrança ─────
// Etapas de uma candidatura já enviada. '' (vazio) = aguardando resposta.
export const STAGES = Object.freeze(['', 'replied', 'interview', 'offer', 'closed']);
const STAGE_LABELS = { '': 'Aguardando resposta', replied: 'Empresa respondeu', interview: 'Entrevista', offer: 'Proposta', closed: 'Encerrada' };
export const FOLLOW_UP_DAYS = 7;
export const MAX_FOLLOW_UPS = 2;
const addDays = (iso, days) => new Date(Date.parse(iso) + days * 86400000).toISOString();

// Vaga de formulário: o usuário finaliza no site e confirma aqui. Só existe depois da
// aprovação individual (needs_action nasce de decide → approved).
export function markApplied(id) {
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  // E-mail só entra aqui se o Kito nunca reservou um envio (senão é a conciliação do Gmail).
  const manualMail=item.channel==='email' && !item.outgoing_message_id;
  if (item.status!=='needs_action' || (item.channel==='email' && !manualMail) || !item.decided_at) {
    throw Error('Só candidaturas aprovadas e enviadas por você podem ser marcadas como enviadas.');
  }
  const at=now();
  const note=manualMail?'Enviada pelo seu e-mail, confirmada pelo usuário.':'Inscrição concluída no site da vaga, confirmada pelo usuário.';
  const result=db.prepare(`UPDATE opportunities SET status='submitted',submitted_at=?,submission_ref=?,last_error=NULL,
    stage='',stage_at=?,follow_up_at=?,updated_at=? WHERE id=? AND status='needs_action'`)
    .run(at,note,at,addDays(at,FOLLOW_UP_DAYS),at,id);
  if (!result.changes) throw Error('O estado da candidatura mudou. Atualize a lista.');
  event(id,'submitted',note);
  return get(id);
}

export function setStage(id, stage) {
  if (!STAGES.includes(stage)) throw Error('Etapa inválida.');
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  if (item.status!=='submitted') throw Error('A etapa só vale para candidaturas enviadas.');
  if (item.stage===stage) return item;
  db.prepare('UPDATE opportunities SET stage=?,stage_at=?,updated_at=? WHERE id=?').run(stage,now(),now(),id);
  event(id,'stage',STAGE_LABELS[stage]);
  return get(id);
}

// Data em que a cobrança fica sugerida (padrão: 7 dias após o envio ou a última cobrança).
export function followUpDueAt(item) {
  if (!item || item.status!=='submitted' || item.stage!=='' || (item.follow_ups||0)>=MAX_FOLLOW_UPS) return null;
  if (item.follow_up_at) return item.follow_up_at;
  const base=item.last_follow_up_at || item.submitted_at;
  return base ? addDays(base,FOLLOW_UP_DAYS) : null;
}

export function recordFollowUp(id, how='elsewhere') {
  if (!['email','elsewhere'].includes(how)) throw Error('Forma de cobrança inválida.');
  const item=get(id);
  if (!item) throw Error('Oportunidade inexistente.');
  if (item.status!=='submitted') throw Error('Só candidaturas enviadas podem ser cobradas.');
  const at=now();
  db.prepare(`UPDATE opportunities SET follow_ups=follow_ups+1,last_follow_up_at=?,follow_up_at=?,follow_up_notified_at=NULL,updated_at=? WHERE id=?`)
    .run(at,addDays(at,FOLLOW_UP_DAYS),at,id);
  event(id,'follow_up',how==='email'?'Cobrança enviada pelo Gmail.':'Cobrança feita fora do Kito, registrada pelo usuário.');
  return get(id);
}

export function snoozeFollowUp(id, days) {
  const n=Number(days);
  if (!Number.isInteger(n) || n<1 || n>30) throw Error('Escolha entre 1 e 30 dias.');
  const item=get(id);
  if (!item || item.status!=='submitted') throw Error('Candidatura enviada não encontrada.');
  const at=now();
  db.prepare('UPDATE opportunities SET follow_up_at=?,follow_up_notified_at=NULL,updated_at=? WHERE id=?').run(addDays(at,n),at,id);
  event(id,'follow_up_snoozed',`Lembrar de novo em ${n} ${n===1?'dia':'dias'}.`);
  return get(id);
}

// Candidaturas com cobrança vencida (aguardando resposta, menos de 2 cobranças).
export function dueFollowUps(at=new Date()) {
  const limit=at.toISOString();
  return db.prepare("SELECT * FROM opportunities WHERE status='submitted' AND stage='' AND follow_ups<? ORDER BY submitted_at ASC")
    .all(MAX_FOLLOW_UPS).filter(item => { const due=followUpDueAt(item); return due && due<=limit; });
}
export function markFollowUpNotified(ids, at=new Date()) {
  const stmt=db.prepare('UPDATE opportunities SET follow_up_notified_at=? WHERE id=?');
  for (const id of ids) stmt.run(at.toISOString(),id);
}

export function funnelStats() {
  const rows=db.prepare("SELECT stage, COUNT(*) AS count FROM opportunities WHERE status='submitted' GROUP BY stage").all();
  const counts=Object.fromEntries(STAGES.map(stage => [stage || 'waiting', 0]));
  for (const row of rows) counts[row.stage || 'waiting']=row.count;
  return { submitted: rows.reduce((sum,row) => sum+row.count,0), ...counts };
}

export function markNotified(id) {
  if (!get(id)) throw Error('Oportunidade inexistente.');
  db.prepare('UPDATE opportunities SET notified_at=?,updated_at=? WHERE id=?').run(now(),now(),id);
  event(id,'notified','Notificação enviada ao endereço do usuário.');return get(id);
}
export function queue() {return db.prepare("SELECT * FROM opportunities WHERE status='approved' ORDER BY decided_at ASC").all();}
export function uncertainMailSubmissions() {
  return db.prepare("SELECT * FROM opportunities WHERE status='submitting' AND outgoing_message_id<>'' ORDER BY updated_at ASC LIMIT 30").all();
}
export function notifications() {
  return db.prepare(`SELECT o.* FROM opportunities o LEFT JOIN job_alerts a ON a.opportunity_id=o.id
    WHERE o.notified_at IS NULL AND o.verified_at IS NOT NULL AND o.status='pending_review'
      AND a.opportunity_id IS NULL ORDER BY o.created_at ASC LIMIT 30`).all();
}
export function claimJobAlert(id, messageId) {
  if (!/^<wnd\.alert\.[a-f0-9]{20}\.[a-f0-9]{16}@wnd\.net\.br>$/.test(messageId)) {
    throw Error('Identificador do aviso inválido.');
  }
  const timestamp = now();
  const result = db.prepare(`INSERT OR IGNORE INTO job_alerts
    (opportunity_id,message_id,state,created_at,updated_at)
    SELECT id,?,'sending',?,? FROM opportunities
    WHERE id=? AND notified_at IS NULL AND verified_at IS NOT NULL AND status='pending_review'`)
    .run(messageId,timestamp,timestamp,id);
  if (result.changes) event(id,'alert_claimed','Aviso de vaga reservado para envio ao próprio usuário.');
  return Boolean(result.changes);
}
export function unresolvedJobAlerts() {
  return db.prepare(`SELECT a.*,o.company,o.title FROM job_alerts a
    JOIN opportunities o ON o.id=a.opportunity_id WHERE a.state='sending'
    ORDER BY a.created_at ASC LIMIT 30`).all();
}
export function markJobAlertSent(id, gmailMessageId) {
  if (!gmailMessageId || !/^[a-zA-Z0-9_-]{5,120}$/.test(gmailMessageId)) throw Error('Confirmação Gmail inválida.');
  db.exec('BEGIN IMMEDIATE');
  try {
    const timestamp = now();
    const result = db.prepare(`UPDATE job_alerts SET state='sent',gmail_message_id=?,last_error='',updated_at=?
      WHERE opportunity_id=? AND state='sending'`).run(gmailMessageId,timestamp,id);
    if (result.changes) {
      db.prepare('UPDATE opportunities SET notified_at=?,updated_at=? WHERE id=? AND notified_at IS NULL')
        .run(timestamp,timestamp,id);
      event(id,'notified',`Aviso Gmail confirmado (${gmailMessageId}).`);
    }
    db.exec('COMMIT');
    return Boolean(result.changes);
  } catch(error) { db.exec('ROLLBACK'); throw error; }
}
export function failJobAlert(id, reason) {
  const result = db.prepare(`UPDATE job_alerts SET state='failed',last_error=?,updated_at=?
    WHERE opportunity_id=? AND state='sending'`).run(val(reason,1000),now(),id);
  if (result.changes) event(id,'alert_failed',val(reason,1000));
  return Boolean(result.changes);
}
export function jobAlertStats() {
  return {
    pending: db.prepare(`SELECT COUNT(*) AS count FROM opportunities o LEFT JOIN job_alerts a ON a.opportunity_id=o.id
      WHERE o.notified_at IS NULL AND o.verified_at IS NOT NULL AND o.status='pending_review' AND a.opportunity_id IS NULL`).get().count,
    uncertain:db.prepare("SELECT COUNT(*) AS count FROM job_alerts WHERE state='sending'").get().count,
    failed:db.prepare("SELECT COUNT(*) AS count FROM job_alerts WHERE state='failed'").get().count
  };
}
export function desktopNotifications(limit = 5) {
  return db.prepare(`SELECT id,company,title,source_url FROM opportunities
    WHERE desktop_notified_at IS NULL AND verified_at IS NOT NULL
    ORDER BY created_at ASC LIMIT ?`).all(Math.min(10, Math.max(1, Number(limit) || 5)));
}
export function markDesktopNotified(id) {
  const result = db.prepare('UPDATE opportunities SET desktop_notified_at=? WHERE id=? AND desktop_notified_at IS NULL')
    .run(now(), id);
  if (result.changes) event(id, 'desktop_notified', 'Aviso exibido pelo aplicativo Windows.');
  return Boolean(result.changes);
}
export function linkMail(id, threadId, sentMessageId) {
  if (!get(id)) throw Error('Oportunidade inexistente.');
  if (!threadId || !sentMessageId) throw Error('Referência de conversa inválida.');
  db.prepare(`INSERT INTO mail_links (opportunity_id,thread_id,sent_message_id,last_notified_message_id,last_read_message_id,linked_at)
    VALUES (?,?,?,?,?,?) ON CONFLICT(opportunity_id) DO UPDATE SET
    thread_id=excluded.thread_id,sent_message_id=excluded.sent_message_id,
    last_notified_message_id=excluded.last_notified_message_id,
    last_read_message_id=excluded.last_read_message_id,linked_at=excluded.linked_at`)
    .run(id,threadId,sentMessageId,sentMessageId,sentMessageId,now());
  event(id,'mail_linked',`Conversa Gmail ${threadId}`);
}
export function mailLinks() {
  return db.prepare(`SELECT ml.*,o.company,o.title FROM mail_links ml
    JOIN opportunities o ON o.id=ml.opportunity_id ORDER BY ml.linked_at DESC`).all();
}
export function markMailReplyNotified(id, messageId) {
  const result=db.prepare('UPDATE mail_links SET last_notified_message_id=? WHERE opportunity_id=? AND last_notified_message_id<>?').run(messageId,id,messageId);
  if (result.changes) {
    event(id, 'mail_reply', `Nova resposta no Gmail (${messageId}).`);
    // Resposta do recrutador avança o funil sozinha (só de "aguardando" para "respondeu").
    const moved=db.prepare("UPDATE opportunities SET stage='replied',stage_at=?,updated_at=? WHERE id=? AND status='submitted' AND stage=''").run(now(),now(),id);
    if (moved.changes) event(id,'stage','Empresa respondeu (detectado no Gmail).');
  }
  return Boolean(result.changes);
}
export function acknowledgeMailReply(id) {
  const result=db.prepare('UPDATE mail_links SET last_read_message_id=last_notified_message_id WHERE thread_id=?').run(id);
  if (!result.changes) throw Error('Conversa não vinculada a candidatura.');
}
export function startRun(notes='') {return Number(db.prepare('INSERT INTO runs (started_at,notes) VALUES (?,?)').run(now(),val(notes,2000)).lastInsertRowid);}
export function finishRun(id,status,found=0,added=0,notes='',details=null) {
  if (!['completed','failed'].includes(status)) throw Error('Status de execução inválido.');
  let serialized='';
  if (details && typeof details==='object') {
    serialized=JSON.stringify(details);
    if (serialized.length>60000) serialized=JSON.stringify({ ...details, samples: [] });
  }
  const result=db.prepare('UPDATE runs SET ended_at=?,status=?,found=?,added=?,notes=?,details=? WHERE id=? AND ended_at IS NULL').run(now(),status,Number(found)||0,Number(added)||0,val(notes,2000),serialized,id);
  if (!result.changes) throw Error('Execução não encontrada ou já concluída.');
}
export function packet(id) {
  const item=get(id); if(!item) throw Error('Oportunidade inexistente.');
  const folder=join(process.env.VAGAS_OUTBOX_PATH || join(root,'outbox'),id);mkdirSync(folder,{recursive:true});
  const fields={...item,created_at:item.created_at};
  writeFileSync(join(folder,'candidatura.json'),JSON.stringify(fields,null,2),'utf8');
  writeFileSync(join(folder,'apresentacao.txt'),`${item.subject}\n\n${item.cover_letter}\n`,'utf8');
  if(item.resume_path) {
    const file=resolveResumePath(item.resume_path);
    copyFileSync(file,join(folder,basename(file)));
  }
  event(id,'packet_created',folder);
  return folder;
}
export function close() {db.close();}
