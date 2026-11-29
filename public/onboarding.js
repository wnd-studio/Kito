// Entrevista de primeira vez. Carregado depois de app.js e usa as funções globais dele
// (api, load, toast, escapeHTML, icon, state, navigate). Tudo fica dentro de #onboarding,
// com listeners próprios; as respostas vão de uma vez para POST /api/onboarding.
(() => {
  const AREAS = [
    ['motion', 'Motion design'], ['editor de vídeo', 'Edição de vídeo'], ['designer gráfico', 'Design gráfico'],
    ['ux', 'UX / UI'], ['ilustrador', 'Ilustração'], ['3d artist', '3D'], ['social media', 'Social media'],
    ['marketing', 'Marketing'], ['redator', 'Redação'], ['desenvolvedor', 'Desenvolvimento'], ['frontend', 'Front-end'], ['dados', 'Dados']
  ];
  const LEVELS = [['estagio', 'Estágio'], ['junior', 'Júnior'], ['pleno', 'Pleno'], ['senior', 'Sênior']];
  const ROUTINE_IDEAS = [
    ['Ração dos cachorros', '08:00'], ['Tomar remédio', '09:00'], ['Beber água', '10:00'],
    ['Revisar vagas novas', '07:30'], ['Exercício', '18:00'], ['Estudar', '20:00']
  ];
  const STEPS = ['welcome', 'name', 'areas', 'where', 'profile', 'routine', 'automation', 'done'];
  const QUESTIONS = STEPS.length - 2; // sem boas-vindas e final
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let root = null;
  let restartMode = false;
  let step = 0;
  let saving = false;
  let answers = null;

  function freshAnswers() {
    const prefs = state.hub?.job_preferences || {};
    const automation = state.hub?.automation || {};
    const terms = String(prefs.keywords || '').split(',').map(t => t.trim()).filter(Boolean);
    return {
      name: state.hub?.profile?.name || '',
      areas: terms,
      remoteOnly: Boolean(prefs.remote_only),
      city: prefs.localities || '',
      // Só pré-marca ao refazer: numa instalação nova o padrão não é uma escolha do usuário.
      level: state.hub?.profile?.onboarded && prefs.exclude_senior === false ? 'senior' : '',
      portfolio: prefs.portfolio_url || '',
      summary: prefs.profile_summary || '',
      summaryEn: prefs.profile_summary_en || '',
      routines: ROUTINE_IDEAS.map(([title, time]) => ({ title, time, on: false, idea: true })),
      dailySearch: automation.daily_search !== false,
      searchTime: automation.search_time || '07:00',
      reminders: automation.routine_reminders !== false,
      startup: Boolean(window.wndWindow && state.startup?.supported)
    };
  }

  const firstName = () => answers.name.trim().split(/\s+/)[0] || '';
  const progress = () => {
    if (step === 0 || step === STEPS.length - 1) return '';
    return `<div class="onb-progress" aria-label="Etapa ${step} de ${QUESTIONS}"><span>Etapa ${step} de ${QUESTIONS}</span><progress class="progress-meter compact" value="${step}" max="${QUESTIONS}"></progress></div>`;
  };
  const nav = (next = 'Continuar', { optional = false } = {}) => `<div class="onb-actions">
    ${step > 1 ? '<button type="button" class="button outline" data-onb="back">Voltar</button>' : '<span></span>'}
    <div>${optional ? '<button type="button" class="onb-skip" data-onb="skip-step">Pular esta etapa</button>' : ''}<button type="submit" class="button primary onb-next">${next}</button></div>
  </div>`;

  const views = {
    welcome: () => `<div class="onb-hero">
        <div class="onb-mark" aria-hidden="true"><img src="/kito-mark.png" alt=""></div>
        <h1 class="onb-rise" id="onb-title">Oi! Eu sou o Kito.</h1>
        <p class="onb-rise">Vou te fazer algumas perguntas rápidas para buscar vagas certas, lembrar da sua rotina e deixar tudo do seu jeito. Leva uns 2 minutos.</p>
        <div class="onb-rise onb-hero-actions"><button type="submit" class="button primary onb-next">Começar</button>
        <button type="button" class="onb-skip" data-onb="skip-all">Pular por agora</button></div>
      </div>`,
    name: () => `${progress()}<h1 id="onb-title">Como posso te chamar?</h1>
      <p class="onb-lead">Seu nome aparece na saudação do dia.</p>
      <label class="form-field onb-field"><span>Nome ou apelido</span><input name="name" maxlength="60" autocomplete="given-name" value="${escapeHTML(answers.name)}" placeholder="Ex.: Ana"></label>
      ${nav()}`,
    areas: () => `${progress()}<h1 id="onb-title">Com o que você trabalha${firstName() ? `, ${escapeHTML(firstName())}` : ''}?</h1>
      <p class="onb-lead">Escolha uma ou mais áreas. Eu também procuro cargos parecidos (ex.: "Edição de vídeo" encontra "Videomaker").</p>
      <div class="onb-chips" role="group" aria-label="Áreas">${allAreaChips()}</div>
      <label class="form-field onb-field onb-inline"><span>Outra área</span><span class="onb-add"><input name="custom_area" maxlength="60" placeholder="Ex.: fotografia"><button type="button" class="button outline" data-onb="add-area">Adicionar</button></span></label>
      <p class="onb-error" role="alert" hidden></p>
      ${nav()}`,
    where: () => `${progress()}<h1 id="onb-title">Onde você quer trabalhar?</h1>
      <div class="onb-cards" role="radiogroup" aria-label="Modo de trabalho">
        ${radioCard('mode', 'remote', 'Só remoto', 'De casa, para empresas de qualquer lugar.', answers.remoteOnly)}
        ${radioCard('mode', 'both', 'Remoto ou na minha cidade', 'Também presencial ou híbrido perto de você.', !answers.remoteOnly)}
      </div>
      <label class="form-field onb-field" ${answers.remoteOnly ? 'hidden' : ''} data-onb-city><span>Sua cidade ou região</span><input name="city" maxlength="200" value="${escapeHTML(answers.city)}" placeholder="Ex.: Recife, Olinda"><small>Separe por vírgula se forem várias.</small></label>
      <fieldset class="onb-levels"><legend>Seu momento na carreira</legend><div class="onb-chips">${LEVELS.map(([id, label]) => `<label class="onb-chip"><input type="radio" name="level" value="${id}" ${answers.level === id ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
      ${nav()}`,
    profile: () => `${progress()}<h1 id="onb-title">Para suas apresentações</h1>
      <p class="onb-lead">Opcional. Entra no texto que acompanha cada candidatura, e você revisa antes de aprovar.</p>
      <label class="form-field onb-field"><span>Link do portfólio</span><input name="portfolio" type="url" maxlength="300" value="${escapeHTML(answers.portfolio)}" placeholder="https://"></label>
      <label class="form-field onb-field"><span>Resumo em uma ou duas frases</span><textarea name="summary" rows="3" maxlength="1200" placeholder="Ex.: Sou motion designer com 3 anos de experiência em vídeos para redes sociais.">${escapeHTML(answers.summary)}</textarea></label>
      <label class="form-field onb-field"><span>O mesmo resumo em inglês (para vagas em inglês)</span><textarea name="summary_en" rows="2" maxlength="1200" placeholder="Ex.: I'm a motion designer with 3 years of experience in social media videos.">${escapeHTML(answers.summaryEn)}</textarea></label>
      <p class="onb-error" role="alert" hidden></p>
      ${nav('Continuar', { optional: true })}`,
    routine: () => `${progress()}<h1 id="onb-title">O que você não pode esquecer?</h1>
      <p class="onb-lead">Marque as atividades do dia. Na hora certa, aparece um aviso no Windows.</p>
      <div class="onb-routines">${answers.routines.map((r, i) => `<div class="onb-routine ${r.on ? 'is-on' : ''}">
        <label><input type="checkbox" class="custom-check" data-onb-routine="${i}" ${r.on ? 'checked' : ''}><span>${escapeHTML(r.title)}</span></label>
        <input type="time" class="settings-time" data-onb-time="${i}" value="${escapeHTML(r.time)}" aria-label="Horário de ${escapeHTML(r.title)}">
      </div>`).join('')}</div>
      <label class="form-field onb-field onb-inline"><span>Outra atividade</span><span class="onb-add"><input name="custom_routine" maxlength="200" placeholder="Ex.: Passear com os cachorros"><input type="time" class="settings-time" name="custom_time" value="12:00" aria-label="Horário"><button type="button" class="button outline" data-onb="add-routine">Adicionar</button></span></label>
      <p class="onb-error" role="alert" hidden></p>
      ${nav('Continuar', { optional: true })}`,
    automation: () => `${progress()}<h1 id="onb-title">Deixe o Kito trabalhar por você</h1>
      <div class="settings-list onb-settings">
        <label class="settings-row"><span><strong>Buscar vagas todo dia</strong><small>Você recebe um aviso no Windows com as vagas novas.</small></span><input type="checkbox" class="switch-input" name="daily" ${answers.dailySearch ? 'checked' : ''}><span class="switch-ui" aria-hidden="true"></span></label>
        <label class="settings-row settings-row-nested" ${answers.dailySearch ? '' : 'hidden'} data-onb-time-row><span><strong>Horário da busca</strong></span><input type="time" class="settings-time" name="search_time" value="${escapeHTML(answers.searchTime)}"></label>
        <label class="settings-row"><span><strong>Lembretes da rotina</strong><small>Aviso na hora de cada atividade.</small></span><input type="checkbox" class="switch-input" name="reminders" ${answers.reminders ? 'checked' : ''}><span class="switch-ui" aria-hidden="true"></span></label>
        ${window.wndWindow && state.startup?.supported ? `<label class="settings-row"><span><strong>Iniciar com o Windows</strong><small>Recomendado: busca e lembretes funcionam mesmo com a janela fechada.</small></span><input type="checkbox" class="switch-input" name="startup" ${answers.startup ? 'checked' : ''}><span class="switch-ui" aria-hidden="true"></span></label>` : ''}
      </div>
      <p class="onb-note">Nenhuma candidatura é enviada sem a sua aprovação, uma por uma.</p>
      <p class="onb-error" role="alert" hidden></p>
      ${nav('Concluir')}`,
    done: () => {
      const routines = answers.routines.filter(r => r.on);
      const lines = [
        answers.areas.length ? `Vou procurar vagas de ${escapeHTML(listText(answers.areas.map(areaLabel)))}.` : '',
        answers.dailySearch ? `Toda manhã, às ${escapeHTML(answers.searchTime)}, chegam as vagas novas.` : 'A busca automática ficou desligada. Use "Buscar vagas" quando quiser.',
        routines.length && answers.reminders ? `${routines.length === 1 ? 'Vou te lembrar de 1 atividade' : `Vou te lembrar de ${routines.length} atividades`} na rotina.` : ''
      ].filter(Boolean);
      return `<div class="onb-hero onb-finish">
        <svg class="onb-check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>
        <h1 class="onb-rise" id="onb-title">Tudo pronto${firstName() ? `, ${escapeHTML(firstName())}` : ''}!</h1>
        <ul class="onb-summary onb-rise">${lines.map(line => `<li>${line}</li>`).join('')}</ul>
        <div class="onb-rise onb-hero-actions">${answers.areas.length ? '<button type="button" class="button primary" data-onb="first-search">Buscar minhas primeiras vagas</button>' : ''}
        <button type="button" class="${answers.areas.length ? 'onb-skip' : 'button primary'}" data-onb="finish">Ir para o início</button></div>
      </div>`;
    }
  };

  function areaLabel(term) { return AREAS.find(([value]) => value === term)?.[1] || term; }
  function listText(items) { return items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : items[0] || ''; }
  function allAreaChips() {
    const custom = answers.areas.filter(term => !AREAS.some(([value]) => value === term));
    return [...AREAS, ...custom.map(term => [term, term])].map(([value, label]) =>
      `<label class="onb-chip"><input type="checkbox" name="area" value="${escapeHTML(value)}" ${answers.areas.includes(value) ? 'checked' : ''}><span>${escapeHTML(label)}</span></label>`).join('');
  }
  function radioCard(name, value, title, detail, checked) {
    return `<label class="onb-card"><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''}><span><strong>${title}</strong><small>${detail}</small></span></label>`;
  }

  function showError(message) {
    const el = root.querySelector('.onb-error');
    if (el) { el.textContent = message; el.hidden = false; }
    else toast(message, 'error');
  }

  function render(direction = 1) {
    const form = root.querySelector('.onb-panel');
    form.dataset.step = STEPS[step];
    // Ao refazer, dá para sair sem salvar (botão e Esc). Na primeira vez, a saída é "Pular por agora".
    const closeButton = restartMode && STEPS[step] !== 'done'
      ? '<button type="button" class="onb-close" data-onb="cancel" aria-label="Fechar sem salvar" title="Fechar sem salvar"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg></button>' : '';
    form.innerHTML = closeButton + views[STEPS[step]]();
    form.classList.remove('onb-enter-back', 'onb-enter');
    if (!reduceMotion.matches) { void form.offsetWidth; form.classList.add(direction < 0 ? 'onb-enter-back' : 'onb-enter'); }
    // Foco no primeiro campo da pergunta; campos de "adicionar outra" não contam.
    const focusTarget = form.querySelector('input:not([type=checkbox]):not([type=radio]):not([type=time]):not(.onb-add input), textarea')
      || form.querySelector('.onb-chip input, .onb-card input:checked, .onb-routine input[type=checkbox]')
      || form.querySelector('.onb-next, [data-onb="first-search"], [data-onb="finish"]');
    focusTarget?.focus({ preventScroll: true });
  }

  // Lê o passo atual para as respostas. Devolve mensagem de erro ou ''.
  function collect() {
    const form = root.querySelector('.onb-panel');
    const value = name => form.elements[name]?.value ?? '';
    switch (STEPS[step]) {
      case 'name': answers.name = value('name').trim(); return '';
      case 'areas': {
        answers.areas = [...form.querySelectorAll('input[name="area"]:checked')].map(input => input.value);
        return answers.areas.length ? '' : 'Escolha pelo menos uma área, ou escreva a sua em "Outra área".';
      }
      case 'where': {
        answers.remoteOnly = form.querySelector('input[name="mode"]:checked')?.value === 'remote';
        answers.city = answers.remoteOnly ? '' : value('city').trim();
        answers.level = form.querySelector('input[name="level"]:checked')?.value || '';
        return '';
      }
      case 'profile': {
        let portfolio = value('portfolio').trim();
        // Aceita "meusite.com" e completa o protocolo (Lei de Postel).
        if (portfolio && !/^https?:\/\//i.test(portfolio)) portfolio = `https://${portfolio}`;
        if (portfolio) { try { new URL(portfolio); } catch { return 'Esse link não parece válido. Confira ou deixe em branco.'; } }
        answers.portfolio = portfolio;
        answers.summary = value('summary').trim();
        answers.summaryEn = value('summary_en').trim();
        return '';
      }
      case 'routine': {
        for (const routine of answers.routines) if (routine.on && routine.time && !TIME.test(routine.time)) return `Confira o horário de "${routine.title}".`;
        return '';
      }
      case 'automation': {
        answers.dailySearch = form.elements.daily.checked;
        answers.searchTime = value('search_time') || '07:00';
        answers.reminders = form.elements.reminders.checked;
        if (form.elements.startup) answers.startup = form.elements.startup.checked;
        return TIME.test(answers.searchTime) ? '' : 'Informe o horário da busca, por exemplo 07:00.';
      }
      default: return '';
    }
  }

  async function save() {
    saving = true;
    const button = root.querySelector('.onb-next');
    if (button) { button.disabled = true; button.textContent = 'Salvando...'; }
    try {
      await api('/api/onboarding', {
        name: answers.name,
        job: {
          keywords: answers.areas.join(', '), localities: answers.city, remote_only: answers.remoteOnly,
          ...(answers.level ? { exclude_senior: answers.level !== 'senior' } : {}),
          portfolio_url: answers.portfolio, profile_summary: answers.summary, profile_summary_en: answers.summaryEn
        },
        routines: answers.routines.filter(r => r.on).map(({ title, time }) => ({ title, time })),
        automation: { daily_search: answers.dailySearch, search_time: answers.searchTime, routine_reminders: answers.reminders }
      });
      if (window.wndWindow && state.startup?.supported && answers.startup !== Boolean(state.startup.enabled)) {
        try { state.startup = await window.wndWindow.setStartup(answers.startup); } catch { /* ajustável depois em Configurações */ }
      }
      step = STEPS.length - 1;
      render();
      load({ forceRender: true }).catch(() => {});
    } catch (error) {
      showError(error.message);
      if (button) { button.disabled = false; button.textContent = 'Concluir'; }
    } finally {
      saving = false;
    }
  }

  function close() {
    if (!root) return;
    root.remove();
    root = null;
    document.body.classList.remove('onb-open');
    document.getElementById('app')?.removeAttribute('inert');
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (saving) return;
    if (STEPS[step] === 'done') return;
    const error = collect();
    if (error) return showError(error);
    if (STEPS[step] === 'automation') return save();
    step++;
    render(1);
  }

  async function onClick(event) {
    const target = event.target.closest('[data-onb]');
    if (!target) return;
    const action = target.dataset.onb;
    const form = root.querySelector('.onb-panel');
    if (action === 'back') { collect(); step = Math.max(1, step - 1); return render(-1); }
    if (action === 'skip-step') { step++; return render(1); }
    if (action === 'cancel') { close(); return toast('Nada foi alterado.'); }
    if (action === 'skip-all') {
      try { await api('/api/onboarding', { skip: true }); } catch (error) { return toast(error.message, 'error'); }
      close();
      toast('Tudo bem. Você pode fazer a entrevista depois em Configurações.');
      return load({ forceRender: true }).catch(() => {});
    }
    if (action === 'add-area') {
      const input = form.elements.custom_area;
      const term = input.value.trim().replace(/,/g, ' ');
      if (!term) return input.focus();
      answers.areas = [...new Set([...[...form.querySelectorAll('input[name="area"]:checked')].map(i => i.value), term])];
      form.querySelector('.onb-chips').innerHTML = allAreaChips();
      input.value = '';
      input.focus();
      return;
    }
    if (action === 'add-routine') {
      const title = form.elements.custom_routine.value.trim();
      const time = form.elements.custom_time.value;
      if (!title) return form.elements.custom_routine.focus();
      if (time && !TIME.test(time)) return showError('Informe um horário válido, por exemplo 12:00.');
      answers.routines.push({ title, time, on: true });
      return render(0);
    }
    if (action === 'first-search') {
      close();
      navigate('vagas', true, false);
      setTimeout(() => document.querySelector('[data-action="search-new-jobs"]')?.click(), 50);
      return;
    }
    if (action === 'finish') { close(); navigate('overview', true, true); }
  }

  function onChange(event) {
    const t = event.target;
    if (t.dataset.onbRoutine !== undefined) {
      const routine = answers.routines[Number(t.dataset.onbRoutine)];
      routine.on = t.checked;
      t.closest('.onb-routine')?.classList.toggle('is-on', t.checked);
    }
    if (t.dataset.onbTime !== undefined) {
      const routine = answers.routines[Number(t.dataset.onbTime)];
      routine.time = t.value;
      if (!routine.on && t.value) { routine.on = true; const box = root.querySelector(`[data-onb-routine="${t.dataset.onbTime}"]`); if (box) box.checked = true; t.closest('.onb-routine')?.classList.add('is-on'); }
    }
    if (t.name === 'mode') root.querySelector('[data-onb-city]').hidden = t.value === 'remote';
    if (t.name === 'daily') root.querySelector('[data-onb-time-row]').hidden = !t.checked;
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && restartMode && !saving) { event.preventDefault(); close(); toast('Nada foi alterado.'); return; }
    // Enter num campo de "outra área/atividade" adiciona em vez de avançar.
    if (event.key === 'Enter' && (event.target.name === 'custom_area' || event.target.name === 'custom_routine') && event.target.value.trim()) {
      event.preventDefault();
      root.querySelector(event.target.name === 'custom_area' ? '[data-onb="add-area"]' : '[data-onb="add-routine"]').click();
    }
    // Mantém o foco dentro da entrevista.
    if (event.key === 'Tab') {
      const focusable = [...root.querySelectorAll('button, input, textarea, a[href]')].filter(el => !el.disabled && el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }

  function open({ restart = false } = {}) {
    if (root) return;
    answers = freshAnswers();
    restartMode = restart;
    step = restart ? 1 : 0;
    root = document.createElement('div');
    root.id = 'onboarding';
    root.className = 'onboarding';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'onb-title');
    root.innerHTML = '<div class="onb-backdrop" aria-hidden="true"><span></span><span></span></div><form class="onb-panel" novalidate></form>';
    document.body.append(root);
    document.body.classList.add('onb-open');
    document.getElementById('app')?.setAttribute('inert', '');
    root.addEventListener('submit', onSubmit);
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('keydown', onKeydown);
    render(1);
  }

  window.kitoOnboarding = { open, close };
})();
