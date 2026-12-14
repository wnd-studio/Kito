// Calendário: repetição dos compromissos. Sem import/export: a tela carrega como script
// comum e o Node importa o mesmo arquivo. Datas sempre "AAAA-MM-DD" e contas em UTC,
// para o fuso nunca empurrar a segunda-feira para o domingo.
(() => {
  const DAY = 86400000;
  const pad = value => String(value).padStart(2, '0');
  const toMs = day => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  const toDay = ms => new Date(ms).toISOString().slice(0, 10);
  const weekday = day => new Date(toMs(day)).getUTCDay();
  const addDays = (day, amount) => toDay(toMs(day) + amount * DAY);
  const addMonths = (month, amount) =>
    toDay(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + amount, 1)).slice(0, 7);
  const monthLength = month => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  // Dia 31 em mês curto (e 29/02 fora de ano bissexto) cai no último dia do mês.
  const clamp = (month, date) => `${month}-${pad(Math.min(date, monthLength(month)))}`;
  const chosenWeekdays = event => {
    const list = String(event.weekdays || '').split(',').filter(Boolean).map(Number);
    return list.length ? list : [weekday(event.date)];
  };

  // Dias em que o compromisso acontece dentro do intervalo (inclusive).
  function eventDays(event, from, to) {
    const start = event.date;
    const first = start > from ? start : from;
    if (first > to) return [];
    const days = [];
    if (event.repeat === 'weekly') {
      const chosen = chosenWeekdays(event);
      for (let day = first; day <= to; day = addDays(day, 1)) if (chosen.includes(weekday(day))) days.push(day);
    } else if (event.repeat === 'monthly' || event.repeat === 'yearly') {
      for (let month = first.slice(0, 7); month <= to.slice(0, 7); month = addMonths(month, 1)) {
        if (event.repeat === 'yearly' && month.slice(5) !== start.slice(5, 7)) continue;
        const day = clamp(month, Number(start.slice(8)));
        if (day >= first && day <= to) days.push(day);
      }
    } else if (start >= from) days.push(start);
    const skipped = String(event.skips || '').split(',');
    return days.filter(day => !skipped.includes(day));
  }

  // Todas as ocorrências do intervalo, em ordem. Sem horário vem primeiro (dia inteiro).
  const occurrences = (events, from, to) => (events || [])
    .flatMap(event => eventDays(event, from, to).map(day => ({ ...event, day })))
    .sort((a, b) => a.day.localeCompare(b.day) || String(a.time).localeCompare(String(b.time)) || a.id - b.id);

  // Semanas inteiras (domingo a sábado) que cobrem o mês.
  function monthGrid(month) {
    const first = `${month}-01`;
    const start = addDays(first, -weekday(first));
    const cells = Math.ceil((weekday(first) + monthLength(month)) / 7) * 7;
    return Array.from({ length: cells }, (_, index) => addDays(start, index));
  }

  const NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;

  function repeatLabel(event) {
    if (event.repeat === 'weekly') {
      const days = chosenWeekdays(event);
      if (days.length === 7) return 'Todos os dias';
      return `${[0, 6].includes(days[0]) ? 'Todo' : 'Toda'} ${list(days.map(day => NAMES[day]))}`;
    }
    if (event.repeat === 'monthly') return `Todo dia ${Number(event.date.slice(8))}`;
    if (event.repeat === 'yearly') return `Todo ano em ${event.date.slice(8)}/${event.date.slice(5, 7)}`;
    return '';
  }

  globalThis.kitoAgenda = { eventDays, occurrences, monthGrid, repeatLabel, weekday, addDays, addMonths };
})();
