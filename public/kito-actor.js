// Kito animado em 2D (SVG): usado na abertura e no assistente de finanças.
// Movimento com antecipação, squash and stretch e acomodação, feito com a Web Animations API.
// Cada camada anima uma coisa: voo (wrap), flutuar (bob), corpo (escala), olho e boca.
(() => {
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rand = (a, b) => a + Math.random() * (b - a);

  // Mesmo corpo do ícone; os dois olhos são traços iguais (não um ponto e um traço).
  const SVG = `<svg viewBox="0 30 928 600" aria-hidden="true" focusable="false">
    <ellipse class="ka-shadow" cx="464" cy="592" rx="330" ry="24"/>
    <g class="ka-body">
      <path class="ka-shape" d="M48 176C48 153 64 136 88 136H176V56H336V136H720L848 56H880V455C880 506 844 544 792 544H128C79 544 48 504 48 455Z"/>
      <g class="ka-eyes"><rect class="ka-eye" x="352" y="296" width="56" height="104" rx="12"/><rect class="ka-eye" x="520" y="296" width="56" height="104" rx="12"/></g>
    </g>
  </svg>`;

  function create({ size = 96, label = 'Kito' } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'ka-wrap';
    wrap.style.setProperty('--ka-size', `${size}px`);
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', label);
    const bob = document.createElement('div');
    bob.className = 'ka-bob';
    bob.innerHTML = SVG;
    const marks = document.createElement('div');
    marks.className = 'ka-marks';
    marks.setAttribute('aria-hidden', 'true');
    wrap.append(bob, marks);
    const svg = bob.querySelector('svg');
    const body = bob.querySelector('.ka-body');
    const eyes = bob.querySelector('.ka-eyes');
    const eyeList = [...bob.querySelectorAll('.ka-eye')];
    const shadow = bob.querySelector('.ka-shadow');

    const layers = new Map();
    // Uma animação por camada: começar outra cancela a anterior.
    const play = (name, el, frames, options) => {
      layers.get(name)?.cancel();
      const animation = el.animate(frames, options);
      layers.set(name, animation);
      animation.finished.catch(() => {});
      return animation;
    };
    const stop = name => { layers.get(name)?.cancel(); layers.delete(name); };

    let mode = 'idle', blinkTimer = 0, hopping = false;
    const actor = { el: wrap, size };

    function breathe() {
      if (reduced()) return;
      play('breath', body, [
        { transform: 'scale(1,1)' }, { transform: 'scale(.988,1.03)' }, { transform: 'scale(1,1)' }
      ], { duration: 2600, iterations: Infinity, easing: 'ease-in-out' });
      play('float', bob, [
        { transform: 'translateY(0)' }, { transform: 'translateY(-5px)' }, { transform: 'translateY(0)' }
      ], { duration: 3200, iterations: Infinity, easing: 'ease-in-out' });
    }

    const BLINK = [{ transform: 'scaleY(1)' }, { transform: 'scaleY(.1)' }, { transform: 'scaleY(1)' }];
    function blink() {
      clearTimeout(blinkTimer);
      if (!wrap.isConnected && !actor.keepAlive) { blinkTimer = setTimeout(blink, 2000); return; }
      if (!reduced()) {
        for (const e of eyeList) e.animate(BLINK, { duration: 160, easing: 'ease-in-out' });
        // Às vezes pisca duas vezes seguidas.
        if (Math.random() < 0.25) setTimeout(() => { for (const e of eyeList) e.animate(BLINK, { duration: 160 }); }, 280);
      }
      blinkTimer = setTimeout(blink, rand(2200, 5200));
    }

    // Pulo completo: agacha, estica no ar, cai esticado, amassa ao pousar e acomoda.
    async function hop(height = size * 0.34, duration = 900) {
      if (reduced() || hopping) return;
      hopping = true;
      stop('breath'); stop('float');
      const h = -height;
      play('fly', wrap, [
        { transform: 'translateY(0)', offset: 0 },
        { transform: 'translateY(0)', offset: 0.16, easing: 'cubic-bezier(.2,.75,.35,1)' },
        { transform: `translateY(${h}px)`, offset: 0.5, easing: 'cubic-bezier(.6,0,.85,.45)' },
        { transform: 'translateY(0)', offset: 0.74 },
        { transform: 'translateY(0)', offset: 1 }
      ], { duration });
      play('body', body, [
        { transform: 'scale(1,1)', offset: 0 },
        { transform: 'scale(1.16,.8)', offset: 0.16 },
        { transform: 'scale(.86,1.22)', offset: 0.3 },
        { transform: 'scale(.97,1.05)', offset: 0.5 },
        { transform: 'scale(.9,1.14)', offset: 0.7 },
        { transform: 'scale(1.22,.76)', offset: 0.76 },
        { transform: 'scale(.96,1.06)', offset: 0.88 },
        { transform: 'scale(1,1)', offset: 1 }
      ], { duration, easing: 'ease-in-out' });
      play('shadow', shadow, [
        { transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1)', opacity: 1, offset: 0.16 },
        { transform: 'scale(.55)', opacity: .45, offset: 0.5 }, { transform: 'scale(1.15)', opacity: 1, offset: 0.76 }, { transform: 'scale(1)', opacity: 1 }
      ], { duration });
      await wait(duration);
      hopping = false;
      if (mode !== 'think') breathe();
    }

    // Entrada: cai de cima esticado, amassa, quica menos e se acomoda.
    async function enter(drop = size * 3.2) {
      if (reduced()) return;
      hopping = true;
      stop('breath'); stop('float');
      const D = 820;
      play('fly', wrap, [
        { transform: `translateY(${-drop}px)`, offset: 0, easing: 'cubic-bezier(.5,0,.9,.55)' },
        { transform: 'translateY(0)', offset: 0.4, easing: 'cubic-bezier(.2,.7,.35,1)' },
        { transform: `translateY(${-size * 0.3}px)`, offset: 0.62, easing: 'cubic-bezier(.6,0,.85,.45)' },
        { transform: 'translateY(0)', offset: 0.8, easing: 'cubic-bezier(.2,.7,.35,1)' },
        { transform: `translateY(${-size * 0.06}px)`, offset: 0.9, easing: 'ease-in' },
        { transform: 'translateY(0)', offset: 1 }
      ], { duration: D });
      play('body', body, [
        { transform: 'scale(.8,1.34)', offset: 0 },
        { transform: 'scale(.86,1.22)', offset: 0.38 },
        { transform: 'scale(1.32,.66)', offset: 0.43 },
        { transform: 'scale(.9,1.16)', offset: 0.62 },
        { transform: 'scale(1.18,.8)', offset: 0.82 },
        { transform: 'scale(.97,1.04)', offset: 0.92 },
        { transform: 'scale(1,1)', offset: 1 }
      ], { duration: D, easing: 'ease-in-out' });
      play('shadow', shadow, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(.2)', opacity: 0, offset: 0.2 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.43 }, { transform: 'scale(1)', opacity: 1 }], { duration: D });
      await wait(D);
      hopping = false;
      if (mode !== 'think') breathe();
    }

    // Pensando: um único voo contínuo de ida e volta pelo palco, com arco, inclinação e interrogações.
    // É uma animação só (sem reiniciar a cada quadro), por isso não dá saltos.
    const QS = ['?', '?', '?'];
    function startThink() {
      stop('breath'); stop('float'); stop('talk');
      if (reduced()) return;
      const stage = wrap.parentElement;
      const W = Math.max(0, (stage?.clientWidth || 0) - size);
      const arc = size * 0.3;
      if (W < 20) { hop(); return; }
      if (!layers.has('think')) {
        const D = 4400;
        play('think', wrap, [
          { transform: 'translate(0px,0px) rotate(0deg)', offset: 0, easing: 'cubic-bezier(.45,0,.35,1)' },
          { transform: `translate(${W / 2}px,${-arc}px) rotate(7deg)`, offset: 0.25, easing: 'cubic-bezier(.3,0,.45,1)' },
          { transform: `translate(${W}px,0px) rotate(0deg)`, offset: 0.5, easing: 'cubic-bezier(.45,0,.35,1)' },
          { transform: `translate(${W / 2}px,${-arc}px) rotate(-7deg)`, offset: 0.75, easing: 'cubic-bezier(.3,0,.45,1)' },
          { transform: 'translate(0px,0px) rotate(0deg)', offset: 1 }
        ], { duration: D, iterations: Infinity });
        play('body', body, [
          { transform: 'scale(1.16,.84)', offset: 0 }, { transform: 'scale(.92,1.12)', offset: 0.25 },
          { transform: 'scale(1.16,.84)', offset: 0.5 }, { transform: 'scale(.92,1.12)', offset: 0.75 }, { transform: 'scale(1.16,.84)', offset: 1 }
        ], { duration: D, iterations: Infinity, easing: 'ease-in-out' });
        play('gaze', eyes, [
          { transform: 'translateX(18px)', offset: 0 }, { transform: 'translateX(18px)', offset: 0.45 },
          { transform: 'translateX(-18px)', offset: 0.55 }, { transform: 'translateX(-18px)', offset: 0.95 }, { transform: 'translateX(18px)', offset: 1 }
        ], { duration: D, iterations: Infinity, easing: 'ease-in-out' });
        play('shadow', shadow, [
          { transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.6)', opacity: .4, offset: 0.25 },
          { transform: 'scale(1)', opacity: 1, offset: 0.5 }, { transform: 'scale(.6)', opacity: .4, offset: 0.75 }, { transform: 'scale(1)', opacity: 1 }
        ], { duration: D, iterations: Infinity, easing: 'ease-in-out' });
      }
      if (!marks.firstChild) {
        QS.forEach((q, i) => {
          const m = document.createElement('i');
          m.textContent = q;
          m.style.left = `${28 + i * 22}%`;
          m.style.fontSize = `${size * (0.26 + i * 0.05)}px`;
          marks.append(m);
          m.animate([
            { transform: 'translateY(6px) scale(.3) rotate(0deg)', opacity: 0 },
            { transform: `translateY(${-size * 0.18}px) scale(1.15) rotate(${i % 2 ? 14 : -14}deg)`, opacity: 1, offset: 0.35 },
            { transform: `translateY(${-size * 0.4}px) scale(1) rotate(${i % 2 ? -8 : 8}deg)`, opacity: 0 }
          ], { duration: 1500, delay: i * 500, iterations: Infinity, easing: 'ease-out' });
        });
      }
    }

    // Sai do modo pensando voltando suavemente para o ponto de partida.
    async function endThink() {
      const flying = layers.get('think');
      marks.replaceChildren();
      if (!flying) return;
      const from = getComputedStyle(wrap).transform;
      for (const n of ['think', 'body', 'gaze', 'shadow']) stop(n);
      if (from && from !== 'none') {
        play('fly', wrap, [{ transform: from }, { transform: 'translate(0px,0px) rotate(0deg)' }], { duration: 420, easing: 'cubic-bezier(.3,0,.2,1)' });
        play('body', body, [{ transform: 'scale(1.1,.9)' }, { transform: 'scale(.94,1.08)', offset: 0.55 }, { transform: 'scale(1,1)' }], { duration: 420 });
        await wait(430);
      }
      if (mode !== 'think') breathe();
    }

    // Falando: o corpo sobe e desce com um balanço (wiggle), sem mexer a boca.
    function talk(ms) {
      if (reduced() || mode === 'think') return;
      stop('talk');
      if (ms <= 0) return;
      const beat = 460;
      play('talk', svg, [
        { transform: 'translateY(0) rotate(0deg) scale(1,1)', offset: 0 },
        { transform: 'translateY(-7px) rotate(-2.4deg) scale(.97,1.05)', offset: 0.25 },
        { transform: 'translateY(0) rotate(0deg) scale(1.04,.95)', offset: 0.5 },
        { transform: 'translateY(-5px) rotate(2.4deg) scale(.98,1.04)', offset: 0.75 },
        { transform: 'translateY(0) rotate(0deg) scale(1,1)', offset: 1 }
      ], { duration: beat, iterations: Math.max(1, Math.round(ms / beat)), easing: 'ease-in-out' });
    }

    actor.mode = next => {
      const prev = mode;
      mode = next;
      if (next === 'think') { startThink(); return Promise.resolve(); }
      if (prev === 'think') return endThink();
      if (!hopping) breathe();
      return Promise.resolve();
    };
    actor.talk = talk;

    actor.hop = hop;
    actor.enter = enter;
    // Balança a cabeça: usado para avisar de um erro sem assustar.
    actor.shake = () => {
      if (reduced()) return;
      play('shake', wrap, [
        { transform: 'rotate(0)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(0)' }
      ], { duration: 520, easing: 'ease-in-out' });
    };
    actor.mount = holder => {
      if (!holder || wrap.parentElement === holder) return;
      holder.replaceChildren(wrap);
      if (mode === 'think') { if (!layers.has('think')) startThink(); }
      else if (!hopping) breathe();
    };
    actor.destroy = () => { clearTimeout(blinkTimer); for (const a of layers.values()) a.cancel(); layers.clear(); wrap.remove(); };

    wrap.addEventListener('pointerdown', () => hop());
    breathe();
    blinkTimer = setTimeout(blink, 1800);
    return actor;
  }

  // Abertura: o Kito cai, se acomoda e, quando o app termina de carregar, pula e sobe para fora da tela.
  const splash = document.getElementById('kito-splash');
  // No Windows a primeira tela (desktop/boot.html) já fez a entrada; a página do app só continua.
  const booting = document.documentElement.hasAttribute('data-boot');
  const booted = !booting && Boolean(window.wndPrefs);
  let finished = false;
  if (splash) {
    const stage = splash.querySelector('.ks-stage');
    const actor = create({ size: 168, label: 'Kito' });
    actor.keepAlive = true;
    stage.replaceChildren(actor.el);
    const started = Date.now();
    const intro = (async () => {
      if (reduced() || booted) return;
      // Na primeira tela o Kito já aparece no lugar e só pula; no navegador ele cai de cima.
      if (booting) await actor.hop(); else await actor.enter();
      actor.talk(500);
    })();
    const leave = async () => {
      if (finished) return;
      finished = true;
      await intro;
      const left = (booted ? 150 : 600) - (Date.now() - started);
      if (left > 0) await wait(left);
      if (reduced()) { splash.remove(); return; }
      actor.talk(0);
      splash.classList.add('is-leaving');
      actor.el.animate([
        { transform: 'translateY(0)' }, { transform: 'translateY(26px)', offset: 0.22 }, { transform: `translateY(${-window.innerHeight}px)` }
      ], { duration: 480, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' });
      actor.el.firstElementChild.querySelector('.ka-body').animate([
        { transform: 'scale(1.14,.84)' }, { transform: 'scale(.84,1.3)', offset: 0.3 }, { transform: 'scale(.8,1.4)' }
      ], { duration: 480, fill: 'forwards' });
      await wait(260);
      splash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
      await wait(200);
      splash.remove();
      actor.destroy();
    };
    window.kitoSplash = { finish: leave };
    // Rede de segurança: a abertura nunca prende o app (a primeira tela só espera o app chegar).
    if (!booting) setTimeout(leave, 12000);
  }

  // Reabrindo pela bandeja: o app já está pronto, então a marca só passa por cima e não bloqueia toques.
  let replaying = false;
  async function replay() {
    if (replaying || reduced() || document.getElementById('kito-splash')) return;
    replaying = true;
    const layer = document.createElement('div');
    layer.id = 'kito-splash';
    layer.className = 'is-replay';
    layer.setAttribute('aria-hidden', 'true');
    const stage = document.createElement('div');
    stage.className = 'ks-stage';
    const actor = create({ size: 168 });
    actor.keepAlive = true;
    stage.append(actor.el);
    layer.append(stage);
    // Um clique só fecha a animação; nunca chega a um botão que a pessoa não está vendo.
    layer.addEventListener('pointerdown', () => layer.remove());
    document.body.append(layer);
    actor.hop(168 * 0.34, 700);
    await wait(600);
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
    await wait(220);
    layer.remove();
    actor.destroy();
    replaying = false;
  }

  window.kitoActor = { create, replay };
})();
