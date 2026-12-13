// Movimento do Kito, usado no PC e no celular (o app móvel importa este mesmo arquivo).
// Regras: nada atrasa uma ação, nada bloqueia o toque, e "reduzir movimento" desliga os efeitos.
// Tudo por Web Animations/CSSOM: a CSP não permite style="" no HTML gerado.
(() => {
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SPRING = 'cubic-bezier(.34, 1.4, .5, 1)';
  const OUT = 'cubic-bezier(.22, 1, .36, 1)';
  const ROWS = '.task-row, .job-list-item, .transaction-row, .finance-movement, .list-row, .bank-due-row';
  const NUMBERS = '.metric-card-value, .finance-result-value, .hoje-big, .balance-value, .balance-split > span, .summary-text strong, .hoje-stats dd, .finance-flow-row strong';
  const seen = new Map();

  // "R$ 1.234,56" -> {value: 1234.56, decimals: 2, before: "R$ ", after: ""}
  function parse(text) {
    const found = [...text.matchAll(/\d[\d.]*(?:,\d+)?/g)];
    if (found.length !== 1) return null;
    const [raw] = found[0], start = found[0].index;
    return {
      value: Number(raw.replace(/\./g, '').replace(',', '.')), decimals: raw.includes(',') ? raw.split(',')[1].length : 0,
      before: text.slice(0, start), after: text.slice(start + raw.length)
    };
  }

  // Números rolando: do último valor mostrado até o novo.
  function roll(element, from, to) {
    const format = value => to.before + value.toLocaleString('pt-BR', {minimumFractionDigits: to.decimals, maximumFractionDigits: to.decimals}) + to.after;
    // Só o nó de texto muda, para não apagar ícones que estejam junto.
    const node = [...element.childNodes].reverse().find(child => child.nodeType === 3 && /\d/.test(child.nodeValue));
    if (!node) return;
    const final = node.nodeValue, started = performance.now();
    const frame = time => {
      if (!node.isConnected) return;
      const t = Math.max(0, Math.min(1, (time - started) / 500));
      node.nodeValue = t < 1 ? format(from + (to.value - from) * (1 - (1 - t) ** 3)) : final;
      if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  const rowKey = row => {
    const owner = row.matches('[data-id]') ? row : row.querySelector('[data-id]');
    return owner ? `${owner.dataset.toggle || owner.dataset.action || owner.dataset.edit || ''}:${owner.dataset.id}` : null;
  };

  // Chamado depois de cada render. Atualização sem mudança não anima nada.
  function afterRender(root, {view, entering}) {
    const previous = seen.get(view);
    const next = {numbers: new Map(), rows: new Map()};
    root.querySelectorAll(NUMBERS).forEach((element, index) => {
      const text = [...element.childNodes].filter(node => node.nodeType === 3).map(node => node.nodeValue).join('').trim();
      const parsed = parse(text);
      if (!parsed) return;
      next.numbers.set(index, parsed);
      if (entering && element.dataset.count) return; // o Hoje já conta a partir do zero ao abrir
      const before = previous?.numbers.get(index);
      if (before && before.value !== parsed.value && !reduced()) roll(element, before.value, parsed);
    });
    const changed = [];
    let order = 0;
    root.querySelectorAll(ROWS).forEach(row => {
      const key = rowKey(row);
      if (entering && order < 7 && !reduced()) {
        // Entrada em sequência.
        row.animate([{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}],
          {duration: 260, delay: 40 + order * 35, easing: OUT, fill: 'backwards'});
        order++;
      }
      if (!key) return;
      const value = row.textContent + (row.querySelector('input:checked, .checked') ? '1' : '0');
      next.rows.set(key, value);
      if (!entering && previous?.rows.size && previous.rows.get(key) !== value) changed.push(row);
    });
    // Cegueira à mudança: destaca o que mudou. Uma lista inteira trocada (filtro, mês) não conta.
    if (changed.length && changed.length <= 6 && !reduced()) {
      for (const row of changed) row.animate(
        [{backgroundColor: 'color-mix(in srgb, var(--accent) 22%, transparent)'}, {backgroundColor: 'transparent'}],
        {duration: 1400, easing: 'ease-out'});
    }
    seen.set(view, next);
  }

  // Noção de origem: lembra onde foi o último toque.
  let origin = null;
  document.addEventListener('pointerdown', event => {
    const control = event.target.closest?.('button, a, [data-action], .list-row, .task-row');
    origin = {x: event.clientX, y: event.clientY, control, at: performance.now()};
  }, {capture: true, passive: true});
  const recent = () => origin && performance.now() - origin.at < 1500 ? origin : null;

  // O painel cresce a partir do botão que o abriu.
  function grow(panel) {
    const from = recent();
    if (!from || reduced()) return;
    const box = panel.getBoundingClientRect();
    panel.style.transformOrigin = `${from.x - box.left}px ${from.y - box.top}px`;
    panel.animate([{opacity: 0, transform: 'scale(.86)'}, {opacity: 1, transform: 'none'}], {duration: 280, easing: SPRING});
  }

  // Elemento compartilhado: o título tocado viaja até o título do painel.
  function carry(target) {
    const from = recent();
    const row = from?.control?.closest('.job-row, .list-row, .task-row, .transaction-row') || from?.control;
    const source = row?.querySelector('strong');
    if (!source?.isConnected || !target || reduced()) return;
    // Só viaja quando é o mesmo texto dos dois lados.
    const words = element => element.textContent.trim().toLocaleLowerCase('pt-BR');
    if (!words(source) || !(words(target).includes(words(source)) || words(source).includes(words(target)))) return;
    const a = source.getBoundingClientRect(), b = target.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const ghost = document.createElement('span');
    ghost.className = 'motion-ghost';
    ghost.textContent = source.textContent;
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, {left: `${a.left}px`, top: `${a.top}px`, font: getComputedStyle(source).font});
    // Dentro do <dialog> aberto, senão o modal cobre o texto em viagem.
    (target.closest('dialog') || document.body).append(ghost);
    target.style.visibility = 'hidden';
    const scale = parseFloat(getComputedStyle(target).fontSize) / parseFloat(getComputedStyle(source).fontSize) || 1;
    const done = () => { ghost.remove(); target.style.visibility = ''; };
    const flight = ghost.animate([{transform: 'none'}, {transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${scale})`}],
      {duration: 300, easing: OUT});
    flight.onfinish = done;
    flight.oncancel = done;
  }

  // Antecipação: recua um instante antes de sair.
  function leave(row) {
    if (!row?.isConnected || reduced()) return Promise.resolve();
    return row.animate([
      {transform: 'none', opacity: 1}, {transform: 'translateX(10px)', opacity: 1, offset: .25}, {transform: 'translateX(-60%)', opacity: 0}
    ], {duration: 230, easing: 'ease-in', fill: 'forwards'}).finished.catch(() => {});
  }

  // Exagero e esticar: o marcador salta um pouco ao ser marcado.
  function pop(element) {
    if (!element || reduced()) return;
    element.animate([{transform: 'scale(.8, .86)'}, {transform: 'scale(1.18, 1.14)', offset: .55}, {transform: 'none'}], {duration: 240, easing: 'ease-out'});
  }

  // Ilusão de trabalho: mostra as etapas que o processo realmente percorre, sem repetir nem segurar o resultado.
  function phases(element, labels, every = 4000) {
    if (!element) return () => {};
    let index = 0;
    element.textContent = labels[0];
    const timer = setInterval(() => {
      if (index === labels.length - 1) return clearInterval(timer);
      index++;
      element.textContent = labels[index];
      if (!reduced()) element.animate([{opacity: .2}, {opacity: 1}], {duration: 250});
    }, every);
    return () => clearInterval(timer);
  }

  // Arremesso: um puxão rápido para baixo no cabeçalho fecha o painel.
  function flingToClose(panel, handle, close) {
    let start = null;
    handle.addEventListener('pointerdown', event => {
      if (event.target.closest('button, input, select, textarea, a') || window.innerWidth > 740) return;
      start = {y: event.clientY, last: event.clientY, at: event.timeStamp, speed: 0};
      panel.getAnimations().forEach(animation => animation.cancel());
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (!start) return;
      start.speed = (event.clientY - start.last) / Math.max(1, event.timeStamp - start.at);
      start.last = event.clientY;
      start.at = event.timeStamp;
      const distance = event.clientY - start.y;
      // Puxar para cima resiste como um elástico.
      panel.style.transform = `translateY(${distance > 0 ? distance : distance / 6}px)`;
    });
    const end = () => {
      if (!start) return;
      const distance = start.last - start.y, thrown = start.speed > .6 || distance > 140;
      start = null;
      const current = panel.style.transform;
      panel.style.transform = '';
      if (thrown && distance > 24) {
        const exit = panel.animate([{transform: current}, {transform: 'translateY(100%)'}], {duration: 180, easing: 'ease-in'});
        exit.onfinish = exit.oncancel = close;
      } else if (current) panel.animate([{transform: current}, {transform: 'none'}], {duration: 320, easing: SPRING});
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  // Arremesso nas linhas (toque): deslizar para a direita marca como feito. Nunca apaga nada.
  function swipeToCheck(root, tick) {
    let drag = null;
    root.addEventListener('touchstart', event => {
      const row = event.target.closest(ROWS);
      const control = row?.querySelector(tick);
      if (control?.classList.contains('checked')) return void (drag = null); // o gesto só marca, nunca desmarca
      drag = control && event.touches.length === 1 ? {row, control, x: event.touches[0].clientX, y: event.touches[0].clientY, at: event.timeStamp, dx: 0, axis: null} : null;
    }, {passive: true});
    root.addEventListener('touchmove', event => {
      if (!drag) return;
      const dx = event.touches[0].clientX - drag.x, dy = event.touches[0].clientY - drag.y;
      if (!drag.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.axis !== 'x') return;
      if (event.cancelable) event.preventDefault();
      drag.dx = Math.max(0, dx);
      drag.speed = drag.dx / Math.max(1, event.timeStamp - drag.at);
      drag.row.style.transform = `translateX(${drag.dx < 96 ? drag.dx : 96 + (drag.dx - 96) / 4}px)`;
    }, {passive: false});
    const end = event => {
      if (!drag) return;
      const {row, control, dx, speed} = drag;
      drag = null;
      const current = row.style.transform;
      row.style.transform = '';
      if (!current) return;
      if (!reduced()) row.animate([{transform: current}, {transform: 'none'}], {duration: 300, easing: SPRING});
      if (event.type === 'touchend' && (dx > 90 || (speed > .6 && dx > 40))) control.click();
    };
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', end);
  }

  globalThis.kitoMotion = {afterRender, grow, carry, leave, pop, phases, flingToClose, swipeToCheck};
})();
