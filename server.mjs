import http from 'node:http';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { list, stats, recentEvents, recentRuns, ingest, edit, decide, deleteOpportunity, packet, queue, get, mailLinks, markMailReplyNotified, acknowledgeMailReply, transition, notifications, jobAlertStats, resumeFolder, resolveResumePath, markApplied, setStage, recordFollowUp, snoozeFollowUp, followUpDueAt, funnelStats } from './core.mjs';
import { submitApprovedEmail, reconcileSentEmails, sendOpportunityAlert, reconcileJobAlerts } from './gmail.mjs';
import { getHub, getPc, addEvent, editEvent, deleteEvent, skipEvent, addTask, toggleTask, deleteTask, addRoutine, routineDay, deleteRoutine, addTransaction, editTransaction, deleteTransaction, getFinanceBudgets, setFinanceBudget, deleteFinanceBudget, addShortcut, deleteShortcut, setModules, setOverviewLayout, setJobPreferences, setAutomation, completeOnboarding, getProfile, getJobPreferences, addSpace, editSpace, deleteSpace, addSpaceItem, toggleSpaceItem, deleteSpaceItem, addBankItem, removeBankItem, addFinanceBill, setFinanceBillPaid, deleteFinanceBill, setBankCategory, setHealthMeasures, addHealthMeal, deleteHealthMeal, setHealthSleep, importStatement, undoStatementImport } from './hub.mjs';
import { bankSnapshot, financeSnapshot, syncBanking, refreshBankItem } from './banking.mjs';
import { PluggyError } from './pluggy.mjs';
import { askAssistant, assistantStatus, AssistantError } from './finance-assistant.mjs';
import { searchJobs } from './job-search.mjs';
import { followUpDraft, coverLetter, looksEnglish } from './application-prep.mjs';
import { resolveJobPreferences } from './job-preferences.mjs';
import { syncAccount, createSyncAccount, removeSyncAccount, startSyncServer, stopSyncServer, syncListening, syncPort, lanAddresses, SyncError, closeSync } from './sync.mjs';

let PORT = Number(process.env.VAGAS_PORT ?? 4517);
const HOST = '127.0.0.1';
let BASE = `http://${HOST}:${PORT}`;
const csrf = randomBytes(24).toString('hex');
// Segredo de sessão: sem ele nenhum processo local lê a página (e o token CSRF) nem a API.
// O Electron envia o segredo no cabeçalho x-kito-session; o navegador usa um cookie HttpOnly
// obtido pelo link de acesso impresso no console.
const envSession = process.env.KITO_SESSION_TOKEN || '';
export const sessionToken = /^[A-Za-z0-9_-]{32,128}$/.test(envSession) ? envSession : randomBytes(32).toString('base64url');
const SESSION_COOKIE = 'kito_session';
const desktopMode = process.env.VAGAS_DESKTOP === '1';
let accessCode = randomBytes(24).toString('base64url');
const digest = value => createHash('sha256').update(String(value)).digest();
const sameSecret = (a, b) => timingSafeEqual(digest(a), digest(b));
function cookieValue(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}
function authorized(req) {
  const header = req.headers['x-kito-session'];
  if (typeof header === 'string' && header && sameSecret(header, sessionToken)) return true;
  const cookie = cookieValue(req, SESSION_COOKIE);
  return Boolean(cookie) && sameSecret(cookie, sessionToken);
}
export function accessUrl() { return `${BASE}/?token=${accessCode}`; }
class RequestError extends Error {}
let gmail = null;
let notifyMail = () => {};
let mailSyncPromise = null;
let lastMailError = '';
const sending = new Map();

function submitOnce(id) {
  if (sending.has(id)) return sending.get(id);
  const pending = submitApprovedEmail(id, gmail).finally(() => sending.delete(id));
  sending.set(id, pending);
  return pending;
}

export function setGmailService(service, notifier = () => {}) {
  gmail = service;
  notifyMail = notifier;
  if (gmail?.status().authorized) syncMail().catch(error => { lastMailError = error.message; });
}

function requireGmail() {
  if (!gmail) throw Error('Abra o aplicativo Windows para conectar o Gmail.');
  return gmail;
}

function mailStatus() {
  const links = mailLinks();
  return { ...(gmail?.status() || {configured:false,connected:false,email:'',expectedEmail:''}),
    pending:queue().filter(item => item.channel === 'email').length,
    alerts:jobAlertStats(),
    unread:links.filter(link => link.last_notified_message_id !== link.sent_message_id &&
      link.last_read_message_id !== link.last_notified_message_id).length,
    linked:links.map(({opportunity_id,thread_id,company,title,linked_at,last_notified_message_id,last_read_message_id,sent_message_id}) => ({
      opportunityId:opportunity_id,threadId:thread_id,company,title,linkedAt:linked_at,
      unread:last_notified_message_id!==sent_message_id && last_notified_message_id!==last_read_message_id
    })), error:gmail?.status().error || lastMailError };
}

async function syncMail() {
  if (mailSyncPromise) return mailSyncPromise;
  if (!gmail?.status().authorized) return mailStatus();
  mailSyncPromise=(async()=>{
    try {
      await gmail.verifyConnection();
      lastMailError = '';
      // Consulta Enviados antes de lidar com novos envios. Uma resposta HTTP perdida
      // pode ter deixado o registro em 'submitting' embora o Gmail tenha enviado.
      await reconcileSentEmails(gmail, (item, error) => {
        lastMailError = `Não foi possível conciliar ${item.company}: ${error.message}`;
      });
      for (const item of queue().filter(item => item.channel==='email')) {
        try { await submitOnce(item.id); }
        catch(error) { lastMailError=error.message; }
      }
      await reconcileJobAlerts(gmail, (alert,error) => {
        lastMailError = `Não foi possível conferir aviso de ${alert.company}: ${error.message}`;
      });
      for (const item of notifications()) {
        try { await sendOpportunityAlert(item,gmail); }
        catch(error) { lastMailError = `Aviso de ${item.company}: ${error.message}`; }
      }
      for (const link of mailLinks()) {
        try {
          const thread=await gmail.getThread(link.thread_id);
          const sentIndex=thread.messages.findIndex(message => message.id===link.sent_message_id);
          if(sentIndex<0)continue;
          const replies=thread.messages.slice(sentIndex+1).filter(message => {
            const from=message.from.match(/<([^<>]+)>/)?.[1] || message.from;
            return from.trim().toLowerCase()!==gmail.status().email?.toLowerCase();
          });
          const latest=replies.at(-1);
          if(latest && markMailReplyNotified(link.opportunity_id,latest.id)) {
            notifyMail({ company:link.company,title:link.title,from:latest.from,threadId:link.thread_id });
          }
        } catch(error) { lastMailError=error.message; }
      }
      return mailStatus();
    } finally { mailSyncPromise=null; }
  })();
  return mailSyncPromise;
}
const mailTimer=setInterval(()=>syncMail().catch(error=>{lastMailError=error.message;}),120000);
mailTimer.unref?.();
const assets = new Map([
  ['/favicon.svg',['favicon.svg','image/svg+xml']],
  ['/kito-mark.png',['kito-mark.png','image/png']],
  ['/style.css',['style.css','text/css; charset=utf-8']],
  ['/liquid.css',['liquid.css','text/css; charset=utf-8']],
  ['/professional.css',['professional.css','text/css; charset=utf-8']],
  ['/kito.css',['kito.css','text/css; charset=utf-8']],
  ['/app.js',['app.js','text/javascript; charset=utf-8']],
  ['/prefs.js',['prefs.js','text/javascript; charset=utf-8']],
  ['/motion.js',['motion.js','text/javascript; charset=utf-8']],
  ['/onboarding.js',['onboarding.js','text/javascript; charset=utf-8']],
  ['/mascot.js',['mascot.js','text/javascript; charset=utf-8']],
  ['/kito-actor.js',['kito-actor.js','text/javascript; charset=utf-8']],
  ['/agenda.js',['agenda.js','text/javascript; charset=utf-8']]
]);
function json(res,code,body) {
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  res.end(JSON.stringify(body));
}
async function body(req, limit=100000) {
  let text='';
  for await (const chunk of req) {text+=chunk.toString();if(text.length>limit)throw new RequestError('Corpo da requisição grande demais.');}
  try { return JSON.parse(text || '{}'); }
  catch { throw new RequestError('Requisição inválida.'); }
}
const HTML_HEADERS = {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
function unauthorizedPage(res) {
  res.writeHead(401, HTML_HEADERS);
  res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Kito</title><h1>Acesso restrito</h1><p>Abra o Kito pelo aplicativo do Windows ou use o link de acesso exibido no terminal que iniciou o servidor.</p></html>');
}
// Erros de validação do próprio Kito são mensagens para o usuário. Falhas inesperadas
// (SQLite, rede, bugs) recebem resposta genérica e o detalhe fica só no console.
function errorResponse(error) {
  if (error instanceof PluggyError || error instanceof AssistantError || error instanceof SyncError) return [error.status, error.message];
  if (error instanceof RequestError) return [400, error.message];
  if (error?.code === 'ERR_INVALID_URL') return [400, 'Link inválido.'];
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return [504, 'O serviço externo demorou para responder. Tente novamente.'];
  if (isNetworkFailure(error)) {
    console.error('Kito: falha de rede', error?.cause || error);
    return [502, 'Sem conexão com o serviço. Verifique sua internet e tente novamente.'];
  }
  const unexpected = error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError ||
    error instanceof SyntaxError || (typeof error?.code === 'string' && error.code.length > 0) || !(error instanceof Error);
  if (unexpected) {
    console.error('Kito: erro interno', error);
    return [500, 'Erro interno. Tente novamente.'];
  }
  return [400, error.message];
}
const NETWORK_CODES = new Set(['ECONNREFUSED','ECONNRESET','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET']);
function isNetworkFailure(error) {
  if (!error) return false;
  if (error instanceof TypeError && /fetch failed|network/i.test(error.message || '')) return true;
  return NETWORK_CODES.has(error.code) || NETWORK_CODES.has(error.cause?.code);
}
function parseHighlights(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const list = key => Array.isArray(value[key]) ? value[key].filter(entry => typeof entry === 'string').slice(0, 12) : [];
    return { highlights: list('highlights'), matched_keywords: list('matched_keywords') };
  } catch { return null; }
}
function presentOpportunity(item) {
  const requiresConfirmation = item.channel === 'email' && item.status === 'pending_review' && !item.recipient_confirmed;
  let resumeOutside = false;
  if (item.resume_path) { try { resolveResumePath(item.resume_path); } catch { resumeOutside = true; } }
  const { match_highlights: rawHighlights, ...rest } = item;
  return { ...rest, recipient_confirmed: Boolean(item.recipient_confirmed),
    resume_name: item.resume_path ? basename(item.resume_path) : '',
    resume_outside_folder: resumeOutside,
    match_highlights: parseHighlights(rawHighlights),
    follow_up_due_at: followUpDueAt(item),
    // Idioma do anúncio e da apresentação, para sugerir a troca no detalhe da vaga.
    job_language: looksEnglish(`${item.title} ${item.description || item.requirements || ''}`) ? 'en' : 'pt',
    letter_language: looksEnglish(item.cover_letter) ? 'en' : 'pt',
    requires_recipient_confirmation: requiresConfirmation,
    // Só oferece a mensagem pronta se o Kito nunca reservou um envio (senão pode duplicar).
    manual_mail: item.channel==='email' && !item.outgoing_message_id };
}
const MANUAL_MAIL = 'Envio pelo seu e-mail autorizado. Abra a mensagem, anexe o currículo e envie.';
const server=http.createServer(async(req,res)=>{
  try {
    if(![`127.0.0.1:${PORT}`,`localhost:${PORT}`].includes(req.headers.host)) return json(res,403,{error:'Acesso permitido apenas pelo endereço local.'});
    const url = new URL(req.url, BASE);
    if (req.method==='GET' && url.pathname==='/favicon.ico') { res.writeHead(204,{'Cache-Control':'public, max-age=3600'});return res.end(); }
    if (req.method==='GET' && assets.has(url.pathname)) {
      const [name,type]=assets.get(url.pathname);
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
      return res.end(readFileSync(join(import.meta.dirname,'public',name)));
    }
    if (req.method==='GET' && url.pathname==='/' && url.searchParams.has('token')) {
      const token=url.searchParams.get('token')||'';
      const oneTime=sameSecret(token,accessCode);
      if(!oneTime && !sameSecret(token,sessionToken)) return unauthorizedPage(res);
      if(oneTime){
        // O link de acesso vale uma vez. Um novo é gerado para outro navegador.
        accessCode=randomBytes(24).toString('base64url');
        if(!desktopMode) console.log(`Kito: novo link de acesso ${accessUrl()}`);
      }
      res.writeHead(303,{'Location':'/','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'Set-Cookie':`${SESSION_COOKIE}=${sessionToken}; HttpOnly; SameSite=Strict; Path=/`});
      return res.end();
    }
    if (!authorized(req)) {
      if (req.method==='GET' && ['/', '/index.html'].includes(url.pathname)) return unauthorizedPage(res);
      return json(res,401,{error:'Sessão do Kito inválida. Abra o aplicativo novamente.'});
    }
    if (req.method==='GET' && ['/', '/index.html'].includes(url.pathname)) {
      const html=readFileSync(join(import.meta.dirname,'public','index.html'),'utf8')
        .replace('%%CSRF%%',csrf)
        .replace('%%DESKTOP%%',desktopMode?(process.env.KITO_MICA==='1'?'desktop-app desktop-mica':'desktop-app'):'');
      res.writeHead(200,HTML_HEADERS);
      return res.end(html);
    }
    if (req.method==='GET' && url.pathname==='/api/opportunities') return json(res,200,{
      items:list({status:url.searchParams.get('status')||'',search:url.searchParams.get('q')||''}).map(presentOpportunity),
      stats:stats(), funnel:funnelStats(), resume_folder:resumeFolder()});
    const followUpDraftRoute=url.pathname.match(/^\/api\/opportunities\/([a-f0-9]{20})\/follow-up$/);
    if (req.method==='GET' && followUpDraftRoute) {
      const item=get(followUpDraftRoute[1]);
      if (!item || item.status!=='submitted') return json(res,404,{error:'Candidatura enviada não encontrada.'});
      const link=mailLinks().find(entry => entry.opportunity_id===item.id);
      return json(res,200,{ ...followUpDraft(item,{ name:getProfile().name }), threadId:link?.thread_id||'',
        gmail:Boolean(link && gmail?.status().authorized), follow_ups:item.follow_ups, due_at:followUpDueAt(item) });
    }
    if (req.method==='GET' && url.pathname==='/api/activity') return json(res,200,{events:recentEvents(),runs:recentRuns()});
    if (req.method==='GET' && url.pathname==='/api/hub') return json(res,200,getHub(url.searchParams.get('day')||new Date().toISOString().slice(0,10)));
    if (req.method==='GET' && url.pathname==='/api/pc') return json(res,200,getPc());
    if (req.method==='GET' && url.pathname==='/api/banking') return json(res,200,bankSnapshot(url.searchParams.get('month')||undefined));
    if (req.method==='GET' && url.pathname==='/api/finance/overview') return json(res,200,financeSnapshot(url.searchParams.get('month')||undefined));
    if (req.method==='GET' && url.pathname==='/api/sync') return json(res,200,{account:syncAccount(),listening:syncListening(),port:syncPort(),addresses:lanAddresses()});
    if (req.method==='GET' && url.pathname==='/api/finance/assistant') return json(res,200,assistantStatus());
    if (req.method==='GET' && url.pathname==='/api/finance/budgets') return json(res,200,{budgets:getFinanceBudgets()});
    if (req.method==='GET' && url.pathname==='/api/mail/status') return json(res,200,mailStatus());
    if (req.method==='GET' && url.pathname==='/api/mail/inbox') return json(res,200,{threads:await requireGmail().inbox(20)});
    const mailThread=url.pathname.match(/^\/api\/mail\/threads\/([a-z0-9]{8,40})$/i);
    if (req.method==='GET' && mailThread) {
      // Leitura sem efeito colateral. Marcar como lida é POST /api/mail/threads/:id/read.
      const service=requireGmail();
      const thread=await service.getThread(mailThread[1]);
      let replyTo='';
      try { replyTo=service.replyRecipient(thread)?.to || ''; } catch { replyTo=''; }
      return json(res,200,{thread:{...thread,replyTo}});
    }
    if(req.method==='POST') {
      if(req.headers.origin!==BASE || req.headers['x-csrf-token']!==csrf || !String(req.headers['content-type']||'').startsWith('application/json')) return json(res,403,{error:'Origem ou token inválido.'});
      // O extrato chega em base64 e é bem maior que os outros pedidos.
      const data=await body(req, url.pathname==='/api/finance/statement'?3_000_000:undefined);
      if(url.pathname==='/api/sync/account'){
        const account=createSyncAccount(data);
        await startSyncServer();
        return json(res,200,{account,listening:syncListening(),port:syncPort(),addresses:lanAddresses()});
      }
      if(url.pathname==='/api/sync/remove'){removeSyncAccount();stopSyncServer();return json(res,200,{account:null,listening:false});}
      if(url.pathname==='/api/opportunities')return json(res,200,ingest({...data,channel:'manual',source:'Adicionada manualmente'}));
      if(url.pathname==='/api/opportunities/search')return json(res,200,await searchJobs());
      if(url.pathname==='/api/mail/configure')return json(res,200,{status:requireGmail().configure(data.clientId,data.clientSecret)});
      if(url.pathname==='/api/mail/disconnect')return json(res,200,{status:requireGmail().disconnect()});
      if(url.pathname==='/api/mail/connect/cancel')return json(res,200,{status:requireGmail().cancelConnect()});
      if(url.pathname==='/api/mail/connect'){
        const status=await requireGmail().connect();
        // O envio de candidaturas já aprovadas continua enquanto o usuário usa o app.
        syncMail().catch(error=>{lastMailError=error.message;});
        return json(res,200,{status});
      }
      if(url.pathname==='/api/mail/sync')return json(res,200,{status:await syncMail()});
      const mailRead=url.pathname.match(/^\/api\/mail\/threads\/([a-z0-9]{8,40})\/read$/i);
      if(mailRead){
        const linked=mailLinks().some(link=>link.thread_id===mailRead[1]);
        if(linked)acknowledgeMailReply(mailRead[1]);
        return json(res,200,{ok:true,acknowledged:linked});
      }
      const mailReply=url.pathname.match(/^\/api\/mail\/threads\/([a-z0-9]{8,40})\/reply$/i);
      if(mailReply){
        const message=String(data.message||'').trim();
        if(!message || message.length>16000)throw Error('Escreva uma resposta de até 16.000 caracteres.');
        const sent=await requireGmail().reply(mailReply[1],message);
        if(!sent.id || !sent.threadId)throw Error('O Gmail não confirmou a resposta. Consulte Enviados antes de repetir.');
        return json(res,200,{sent:true,threadId:sent.threadId});
      }
      if(url.pathname==='/api/events')return json(res,200,{ok:true,...addEvent(data)});
      const eventAction=url.pathname.match(/^\/api\/events\/(\d+)\/(edit|delete|skip)$/);
      if(eventAction){
        const [,id,action]=eventAction;
        return json(res,200,{ok:true,...(action==='edit'?editEvent(id,data):action==='skip'?skipEvent(id,data):deleteEvent(id))});
      }
      if(url.pathname==='/api/tasks')return json(res,200,{ok:true,...addTask(data)});
      if(url.pathname==='/api/routines')return json(res,200,{ok:true,...addRoutine(data)});
      if(url.pathname==='/api/finance/statement')return json(res,200,{ok:true,...importStatement(data)});
      if(url.pathname==='/api/finance/statement/undo')return json(res,200,{ok:true,...undoStatementImport(data.batch)});
      if(url.pathname==='/api/transactions')return json(res,200,{ok:true,...addTransaction(data)});
      if(url.pathname==='/api/finance/assistant'){
        // Os números saem do banco local; o que o cliente mandar além da pergunta e do mês é ignorado.
        const month=data.month?String(data.month):undefined;
        return json(res,200,await askAssistant({question:data.question,overview:financeSnapshot(month),balanceCents:bankSnapshot(month).balanceCents,history:data.history}));
      }
      if(url.pathname==='/api/finance/bills')return json(res,200,{ok:true,...addFinanceBill(data)});
      if(url.pathname==='/api/finance/budgets')return json(res,200,{ok:true,budget:setFinanceBudget(data)});
      if(url.pathname==='/api/finance/budgets/remove')return json(res,200,{ok:true,...deleteFinanceBudget(data.category)});
      const transactionEdit=url.pathname.match(/^\/api\/transactions\/(\d+)\/edit$/);
      if(transactionEdit)return json(res,200,{ok:true,...editTransaction(transactionEdit[1],data)});
      const financeBillAction=url.pathname.match(/^\/api\/finance\/bills\/(\d+)\/(paid|delete)$/);
      if(financeBillAction){
        const [,id,action]=financeBillAction;
        return json(res,200,{ok:true,...(action==='paid'?setFinanceBillPaid(id,data.month,data.paid):deleteFinanceBill(id))});
      }
      const bankCategoryAction=url.pathname.match(/^\/api\/banking\/transactions\/([^/]+)\/category$/);
      if(bankCategoryAction)return json(res,200,{ok:true,...setBankCategory(decodeURIComponent(bankCategoryAction[1]),data.category)});
      if(url.pathname==='/api/banking/items')return json(res,200,{ok:true,...addBankItem(data.itemId)});
      if(url.pathname==='/api/banking/sync')return json(res,200,{ok:true,...await syncBanking()});
      const bankRefresh=url.pathname.match(/^\/api\/banking\/items\/([a-f0-9-]+)\/refresh$/);
      if(bankRefresh)return json(res,200,{ok:true,...await refreshBankItem(bankRefresh[1])});
      const bankRemoval=url.pathname.match(/^\/api\/banking\/items\/([a-f0-9-]+)\/remove$/);
      if(bankRemoval)return json(res,200,{ok:true,...removeBankItem(bankRemoval[1])});
      if(url.pathname==='/api/health/measures')return json(res,200,setHealthMeasures(data));
      if(url.pathname==='/api/health/meals')return json(res,200,{ok:true,...addHealthMeal(data)});
      const mealRemoval=url.pathname.match(/^\/api\/health\/meals\/(\d+)\/delete$/);
      if(mealRemoval)return json(res,200,deleteHealthMeal(mealRemoval[1]));
      if(url.pathname==='/api/health/sleep')return json(res,200,setHealthSleep(data));
      if(url.pathname==='/api/shortcuts')return json(res,200,{ok:true,...addShortcut(data)});
      if(url.pathname==='/api/spaces')return json(res,200,{ok:true,...addSpace(data)});
      if(url.pathname==='/api/preferences/modules')return json(res,200,{ok:true,modules:setModules(data)});
      if(url.pathname==='/api/preferences/jobs')return json(res,200,{ok:true,job_preferences:setJobPreferences(data)});
      if(url.pathname==='/api/preferences/automation')return json(res,200,{ok:true,automation:setAutomation(data)});
      if(url.pathname==='/api/onboarding')return json(res,200,{ok:true,...completeOnboarding(data)});
      if(url.pathname==='/api/preferences/overview-layout')return json(res,200,{ok:true,overview_layout:setOverviewLayout(data)});
      const spaceItems=url.pathname.match(/^\/api\/spaces\/(\d+)\/items\/(\d+)\/(toggle|delete)$/);
      if(spaceItems){
        const [,spaceId,itemId,action]=spaceItems;
        return json(res,200,{ok:true,...(action==='toggle'?toggleSpaceItem(spaceId,itemId,!!data.done):deleteSpaceItem(spaceId,itemId))});
      }
      const spaceAction=url.pathname.match(/^\/api\/spaces\/(\d+)\/(items|edit|delete)$/);
      if(spaceAction){
        const [,spaceId,action]=spaceAction;
        return json(res,200,{ok:true,...(action==='items'?addSpaceItem(spaceId,data):action==='edit'?editSpace(spaceId,data):deleteSpace(spaceId))});
      }
      const moduleAction=url.pathname.match(/^\/api\/(tasks|routines|transactions|shortcuts)\/(\d+)\/(toggle|delete)$/);
      if(moduleAction) {
        const [,module,id,action]=moduleAction;
        if(action==='delete') return json(res,200,{ok:true,...({tasks:deleteTask,routines:deleteRoutine,transactions:deleteTransaction,shortcuts:deleteShortcut})[module](id)});
        if(module==='tasks') return json(res,200,{ok:true,...toggleTask(id,!!data.done)});
        if(module==='routines') return json(res,200,{ok:true,...routineDay(id,data.day,!!data.done)});
      }
      // Refaz a apresentação no idioma pedido (só enquanto a vaga está em revisão).
      const letterAction=url.pathname.match(/^\/api\/opportunities\/([a-f0-9]{20})\/letter$/);
      if(letterAction){
        const language=data.language;
        if(!['pt','en'].includes(language))throw Error('Idioma inválido.');
        const item=get(letterAction[1]);
        if(!item)throw Error('Oportunidade inexistente.');
        const prefs=resolveJobPreferences(getJobPreferences());
        const letter=coverLetter(item,{ portfolio:prefs.portfolio_url, profileSummary:prefs.profile_summary,
          profileSummaryEn:prefs.profile_summary_en, name:getProfile().name, language });
        const fields={ cover_letter:letter.cover_letter, ...(item.channel==='email'?{ subject:letter.subject }:{}) };
        return json(res,200,{ok:true,item:presentOpportunity(edit(item.id,fields))});
      }
      // Funil: inscrição feita no site, etapa, cobrança e adiamento da cobrança.
      const funnelAction=url.pathname.match(/^\/api\/opportunities\/([a-f0-9]{20})\/(applied|stage|follow-up|snooze)$/);
      if(funnelAction){
        const [,id,action]=funnelAction;
        if(action==='applied')return json(res,200,{ok:true,item:presentOpportunity(markApplied(id))});
        if(action==='stage')return json(res,200,{ok:true,item:presentOpportunity(setStage(id,String(data.stage??'')))});
        if(action==='snooze')return json(res,200,{ok:true,item:presentOpportunity(snoozeFollowUp(id,data.days))});
        if(data.how==='email'){
          // Envio só por clique do usuário, na conversa já vinculada à candidatura.
          const item=get(id);
          if(!item || item.status!=='submitted')throw Error('Candidatura enviada não encontrada.');
          const link=mailLinks().find(entry => entry.opportunity_id===id);
          if(!link)throw Error('Esta candidatura não tem conversa no Gmail. Cobre pelo canal da vaga e marque como cobrada.');
          const message=String(data.message||'').trim();
          if(!message || message.length>16000)throw Error('Escreva a mensagem de cobrança (até 16.000 caracteres).');
          const sent=await requireGmail().reply(link.thread_id,message);
          if(!sent.id || !sent.threadId)throw Error('O Gmail não confirmou o envio. Confira em Enviados antes de repetir.');
          return json(res,200,{ok:true,sent:true,item:presentOpportunity(recordFollowUp(id,'email'))});
        }
        return json(res,200,{ok:true,item:presentOpportunity(recordFollowUp(id,'elsewhere'))});
      }
      // Aprovada que ficou na fila do Gmail: a pessoa decide enviar pelo próprio e-mail.
      const manualAction=url.pathname.match(/^\/api\/opportunities\/([a-f0-9]{20})\/manual$/);
      if(manualAction){
        const item=get(manualAction[1]);
        if(!item || item.status!=='approved' || item.channel!=='email' || item.outgoing_message_id || sending.has(item.id))throw Error('Só uma candidatura aprovada e ainda não enviada pode ir pelo seu e-mail.');
        return json(res,200,{ok:true,item:presentOpportunity(transition(item.id,'needs_action',MANUAL_MAIL))});
      }
      const opportunityAction=url.pathname.match(/^\/api\/opportunities\/([a-f0-9]{20})\/(edit|approve|reject|packet|delete)$/);
      if(opportunityAction){
        const [,id,action]=opportunityAction;
        const result=action==='edit'?edit(id,data):action==='packet'?{folder:packet(id)}
          :action==='delete'?deleteOpportunity(id):decide(id,action==='approve'?'approved':'rejected');
        if(action==='approve') {
          if(result.channel==='email') {
            if(gmail?.status().authorized){
              try {
                await gmail.verifyConnection();
                const sent=await submitOnce(id);
                return json(res,200,{ok:true,item:sent.item,message:sent.message});
              } catch(error) {
                // A decisão já foi gravada. Falhas na conexão preservam a fila,
                // e uma tentativa incerta fica em processamento para conciliação.
                lastMailError=error.message;
                const current=get(id);
                return json(res,200,{ok:true,item:current,message:current.status==='approved'
                  ? 'Aprovada e aguardando o Gmail. O aplicativo tentará enviar quando a conexão voltar.'
                  : 'Aprovada. Verifique o estado do envio no Correio antes de qualquer nova tentativa.'});
              }
            }
            // Quem configurou o Gmail no Kito continua com a fila; os demais enviam pelo próprio e-mail.
            if(gmail?.status().configured)return json(res,200,{ok:true,item:result,message:'Aprovada. Conecte o Gmail em Correio para enviar automaticamente.'});
            return json(res,200,{ok:true,item:presentOpportunity(transition(id,'needs_action',MANUAL_MAIL)),message:'Aprovada. Abra a mensagem no seu e-mail, anexe o currículo e envie.'});
          }
          return json(res,200,{ok:true,item:transition(id,'needs_action','Inscrição externa autorizada. Abra o link da vaga e finalize o formulário.'),
            message:'Aprovada. Abra a página de inscrição para concluir.'});
        }
        return json(res,200,{ok:true,item:action==='edit'?presentOpportunity(result):result});
      }
    }
    return json(res,404,{error:'Rota não encontrada.'});
  } catch(error) {
    const [status,message]=errorResponse(error);
    return json(res,status,{error:message});
  }
});
export const serverReady = new Promise((resolve, reject) => {
  server.once('error',reject);
  server.listen(PORT,HOST,()=>{
    PORT = server.address().port;
    BASE = `http://${HOST}:${PORT}`;
    // No modo navegador, o link contém um código de uso único que vira cookie de sessão.
    console.log(desktopMode ? `Kito: ${BASE}` : `Kito: ${BASE}\nAbra este link de acesso (uso único): ${accessUrl()}`);
    resolve(BASE);
  });
});
server.on('close',closeSync);
export { server };
