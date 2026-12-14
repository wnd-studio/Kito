// Automação em segundo plano: busca diária de vagas e lembretes da rotina.
// O aplicativo Windows chama automationTick() a cada 30 s e mostra as notificações.
// Horários seguem o relógio local do computador. O estado fica em hub_preferences,
// então reabrir o app não repete a busca do dia nem os lembretes já mostrados.
import { eventsBetween, getAutomation, getAutomationState, patchAutomationState, routinesForDay } from './hub.mjs';

const RETRY_MS = 30 * 60000;          // nova tentativa após falha de rede
const REMINDER_WINDOW_MIN = 60;       // lembrete só vale até 1 h depois do horário
const FOLLOW_UP_HOUR = 9;             // aviso de cobrança só a partir das 9h

export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const minutesOf = time => {
  const match = /^(\d{2}):(\d{2})$/.exec(String(time || ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const minutesNow = date => date.getHours() * 60 + date.getMinutes();

export function dailySearchDue(now, settings, state = {}) {
  if (!settings?.daily_search) return false;
  const target = minutesOf(settings.search_time);
  if (target === null || minutesNow(now) < target) return false;
  if (state.last_search_day === localDay(now)) return false;
  const attempt = Date.parse(state.last_search_attempt_at || '');
  return !(Number.isFinite(attempt) && now.getTime() - attempt < RETRY_MS && attempt <= now.getTime());
}

// Atividades com horário, não concluídas hoje, dentro da janela e ainda não avisadas.
export function dueReminders(now, routines, remindedIds = []) {
  const current = minutesNow(now);
  return routines.filter(routine => {
    const target = minutesOf(routine.time);
    return target !== null && !routine.done && !remindedIds.includes(routine.id) &&
      current >= target && current < target + REMINDER_WINDOW_MIN;
  });
}

// Compromissos do calendário com aviso: da antecedência escolhida até 1 h depois do horário.
// Sem horário (aniversário, prazo), o aviso sai às 9h.
export function dueEvents(now, events, shownKeys = []) {
  const current = minutesNow(now);
  return events.filter(event => {
    if (!(event.remind_min >= 0) || shownKeys.includes(eventKey(event))) return false;
    const at = minutesOf(event.time) ?? 9 * 60;
    const start = Math.max(0, at - (event.time ? event.remind_min : 0));
    return current >= start && current < at + REMINDER_WINDOW_MIN;
  });
}
// Mudou o horário, avisa de novo.
const eventKey = event => `${event.id}@${event.time}`;

function jobsMessage(added, titles) {
  const title = added === 1 ? '1 vaga nova chegou' : `${added} vagas novas chegaram`;
  const shown = titles.slice(0, 2).join(' · ');
  const rest = added - Math.min(2, titles.length);
  const body = shown ? `${shown}${rest > 0 ? ` e mais ${rest}` : ''}` : 'Abra o Kito para revisar.';
  return { title, body };
}

let ticking = false;

// notify({ kind, title, body, view }) é fornecido pelo aplicativo Windows.
// search e pendingJobs podem ser trocados nos testes.
export async function automationTick({ now = new Date(), notify = () => {}, search, pendingJobs, markJobsNotified, dueFollowUps: dueFollowUpsFn, markFollowUpNotified: markFollowUpsFn } = {}) {
  if (ticking) return { skipped: true };
  ticking = true;
  const result = { reminders: 0, search: null };
  try {
    const settings = getAutomation();
    const day = localDay(now);

    if (settings.routine_reminders) {
      const state = getAutomationState();
      const reminded = state.reminded?.day === day && Array.isArray(state.reminded.ids) ? state.reminded.ids : [];
      const due = dueReminders(now, routinesForDay(day), reminded);
      if (due.length) {
        // Grava antes de mostrar: se a notificação falhar, não insiste a cada 30 s.
        patchAutomationState({ reminded: { day, ids: [...reminded, ...due.map(routine => routine.id)] } });
        for (const routine of due) {
          notify({ kind: 'routine', title: `Hora de: ${routine.title}`, body: `Previsto para ${routine.time}. Marque na rotina quando terminar.`, view: 'routine' });
        }
      }
      result.reminders = due.length;
    }

    const state = getAutomationState();
    const shown = state.reminded_events?.day === day && Array.isArray(state.reminded_events.keys) ? state.reminded_events.keys : [];
    const events = dueEvents(now, eventsBetween(day, day), shown);
    if (events.length) {
      patchAutomationState({ reminded_events: { day, keys: [...shown, ...events.map(eventKey)] } });
      for (const event of events) {
        notify({ kind: 'event', title: event.title, body: event.time ? `Hoje às ${event.time}${event.end_time ? ` até ${event.end_time}` : ''}.` : 'É hoje.', view: 'calendar' });
      }
    }
    result.events = events.length;

    // Cobrança: um aviso por dia, a partir das 9h, resumindo as candidaturas sem resposta.
    if (settings.follow_up_reminders && minutesNow(now) >= FOLLOW_UP_HOUR * 60) {
      const core = await import('./core.mjs');
      const due = (dueFollowUpsFn || core.dueFollowUps)(now)
        .filter(item => !item.follow_up_notified_at || localDay(new Date(item.follow_up_notified_at)) !== day);
      if (due.length) {
        (markFollowUpsFn || core.markFollowUpNotified)(due.map(item => item.id), now);
        const first = due[0];
        notify(due.length === 1
          ? { kind: 'follow_up', title: `Hora de cobrar: ${first.company}`, body: `${first.title} · sem resposta desde o envio. Abra o Kito para revisar a mensagem.`, view: 'vagas' }
          : { kind: 'follow_up', title: `${due.length} candidaturas sem resposta`, body: `${due.slice(0, 2).map(item => item.company).join(', ')}${due.length > 2 ? ` e mais ${due.length - 2}` : ''}. Hora de cobrar um retorno.`, view: 'vagas' });
      }
      result.followUps = due.length;
    }

    if (dailySearchDue(now, settings, getAutomationState())) {
      const runSearch = search || (await import('./job-search.mjs')).searchJobs;
      patchAutomationState({ last_search_attempt_at: now.toISOString() });
      try {
        const outcome = await runSearch({ at: now, trigger: 'auto' });
        const summary = { at: now.toISOString(), status: 'ok', added: outcome.added, found: outcome.found, source: outcome.source };
        patchAutomationState({ last_search_day: day, last_search: summary });
        result.search = summary;
        if (outcome.added > 0) {
          // Um aviso resumido no lugar de um por vaga.
          const core = pendingJobs && markJobsNotified ? null : await import('./core.mjs');
          const pending = (pendingJobs || core.desktopNotifications)(10);
          const { title, body } = jobsMessage(outcome.added, pending.map(job => `${job.title} (${job.company})`));
          for (const job of pending) (markJobsNotified || core.markDesktopNotified)(job.id);
          notify({ kind: 'jobs', title, body, view: 'vagas' });
        }
      } catch (error) {
        if (error.code === 'busy') {
          // Busca manual em andamento: tenta de novo no próximo ciclo.
          patchAutomationState({ last_search_attempt_at: null });
        } else {
          const config = error.code === 'config';
          const summary = { at: now.toISOString(), status: config ? 'config' : 'error', added: 0, found: 0, error: error.message };
          // Falta de configuração encerra o dia; falha de rede tenta de novo em 30 min.
          patchAutomationState(config ? { last_search_day: day, last_search: summary } : { last_search: summary });
          result.search = summary;
        }
      }
    }
    return result;
  } finally {
    ticking = false;
  }
}
