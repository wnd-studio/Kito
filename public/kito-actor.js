// Kito animado em 2D (SVG): usado na abertura e no assistente de finanças.
// Movimento com antecipação, squash and stretch e acomodação, feito com a Web Animations API.
// Cada camada anima uma coisa: voo (wrap), flutuar (bob), corpo (escala), olho e boca.
(() => {
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rand = (a, b) => a + Math.random() * (b - a);

  const SVG = `<svg viewBox="0 30 928 600" aria-hidden="true" focusable="false">
    <ellipse class="ka-shadow" cx="464" cy="592" rx="330" ry="24"/>
    <g class="ka-body">
      <path class="ka-shape" d="M48 176C48 153 64 136 88 136H176V56H336V136H720L848 56H880V455C880 506 844 544 792 544H128C79 544 48 504 48 455Z"/>
      <rect class="ka-eye" x="304" y="304" width="56" height="48" rx="6"/>
      <rect class="ka-mouth" x="488" y="408" width="160" height="40" rx="10"/>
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
    wrap.append(bob);
    const body = bob.querySelector('.ka-body');
    const eye = bob.querySelector('.ka-eye');
    const mouth = bob.querySelector('.ka-mouth');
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

    let mode = 'idle', token = 0, blinkTimer = 0, talkUntil = 0, hopping = false;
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

    function blink() {
      clearTimeout(blinkTimer);
      if (!wrap.isConnected && !actor.keepAlive) { blinkTimer = setTimeout(blink, 2000); return; }
      if (!reduced()) {
        eye.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.08)' }, { transform: 'scaleY(1)' }], { duration: 150, easing: 'ease-in-out' });
        // Às vezes pisca duas vezes seguidas.
        if (Math.random() < 0.25) setTimeout(() => eye.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.08)' }, { transform: 'scaleY(1)' }], { duration: 150 }), 260);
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
      const D = 1250;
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

    // Voo de um lado ao outro do palco, em arco, inclinado e esticado na direção do movimento.
    async function flyTo(x0, x1, duration = 900, arc = size * 0.28) {
      if (reduced()) { wrap.style.transform = `translateX(${x1}px)`; return; }
      stop('breath'); stop('float');
      const dir = Math.sign(x1 - x0) || 1;
      const mid = (x0 + x1) / 2;
      const tilt = 9 * dir;
      eye.style.transform = `translateX(${dir * 14}px)`;
      play('fly', wrap, [
        { transform: `translate(${x0}px,0) rotate(0deg)`, offset: 0, easing: 'cubic-bezier(.3,0,.2,1)' },
        { transform: `translate(${mid}px,${-arc}px) rotate(${tilt}deg)`, offset: 0.5, easing: 'cubic-bezier(.4,0,.7,1)' },
        { transform: `translate(${x1}px,0) rotate(0deg)`, offset: 1 }
      ], { duration, fill: 'forwards' });
      play('body', body, [
        { transform: 'scale(1.14,.84)', offset: 0 },
        { transform: 'scale(1.1,.92)', offset: 0.3 },
        { transform: 'scale(.94,1.1)', offset: 0.5 },
        { transform: 'scale(1.08,.9)', offset: 0.8 },
        { transform: 'scale(1.2,.76)', offset: 0.93 },
        { transform: 'scale(1,1)', offset: 1 }
      ], { duration, easing: 'ease-in-out' });
      await wait(duration);
      eye.style.transform = '';
    }

    function setX(x) { stop('fly'); wrap.style.transform = x ? `translateX(${x}px)` : ''; }

    // Pensando: voa de um lado ao outro do palco até alguém chamar mode('idle').
    async function thinkLoop(id) {
      const stage = wrap.parentElement;
      let x = parseFloat(/translateX\(([-\d.]+)px/.exec(wrap.style.transform || '')?.[1]) || 0;
      mouth.style.transform = 'scaleX(.55)';
      while (id === token && mode === 'think') {
        const width = Math.max(0, (stage?.clientWidth || 0) - size);
        const target = x < width / 2 ? width : 0;
        if (width < 20) { await hop(); await wait(300); continue; }
        await flyTo(x, target, rand(850, 1100));
        x = target;
        wrap.style.transform = `translateX(${x}px)`;
        await wait(120);
      }
    }

    // Falando: a boca abre e fecha em sílabas curtas e o corpo acompanha com um leve quique.
    async function talkLoop(id) {
      while (id === token && Date.now() < talkUntil) {
        const open = rand(1.4, 3.1);
        mouth.style.transform = `scale(${rand(0.85, 1.12)},${open})`;
        if (!reduced()) body.animate([{ transform: 'scale(1,1)' }, { transform: `scale(${1 + open * 0.008},${1 - open * 0.012})` }, { transform: 'scale(1,1)' }], { duration: 150 });
        await wait(rand(90, 170));
        if (id !== token) return;
        mouth.style.transform = `scaleY(${rand(0.5, 0.9)})`;
        await wait(rand(40, 110));
      }
      if (id === token) mouth.style.transform = '';
    }

    actor.mode = next => {
      mode = next;
      const id = ++token;
      if (next === 'think') { stop('breath'); thinkLoop(id); }
      else {
        mouth.style.transform = '';
        if (!hopping) breathe();
      }
    };

    // Fala por um tempo (em ms), em paralelo com o que mais estiver acontecendo.
    actor.talk = ms => {
      talkUntil = Date.now() + ms;
      const id = ++token;
      if (mode === 'think') mode = 'idle';
      talkLoop(id);
    };

    actor.hop = hop;
    actor.enter = enter;
    actor.flyTo = flyTo;
    actor.setX = setX;
    // Balança a cabeça: usado para avisar de um erro sem assustar.
    actor.shake = () => {
      if (reduced()) return;
      play('shake', wrap, [
        { transform: 'rotate(0)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(0)' }
      ], { duration: 520, easing: 'ease-in-out' });
    };
    actor.mount = holder => {
      if (!holder) return;
      holder.replaceChildren(wrap);
      if (mode === 'think') actor.mode('think');
      else if (!hopping) breathe();
    };
    actor.destroy = () => { clearTimeout(blinkTimer); token++; for (const a of layers.values()) a.cancel(); layers.clear(); wrap.remove(); };

    wrap.addEventListener('pointerdown', () => hop());
    breathe();
    blinkTimer = setTimeout(blink, 1800);
    return actor;
  }

  // Abertura: o Kito cai, se acomoda e, quando o app termina de carregar, pula e sobe para fora da tela.
  const splash = document.getElementById('kito-splash');
  let finished = false;
  if (splash) {
    const stage = splash.querySelector('.ks-stage');
    const actor = create({ size: 168, label: 'Kito' });
    actor.keepAlive = true;
    stage.replaceChildren(actor.el);
    const started = Date.now();
    const place = () => { splash.style.top = `${document.querySelector('.topbar')?.offsetHeight || 0}px`; };
    place();
    const intro = (async () => {
      if (reduced()) return;
      await wait(150);
      await actor.enter();
      actor.talk(900);
    })();
    const leave = async () => {
      if (finished) return;
      finished = true;
      await intro;
      const left = 1900 - (Date.now() - started);
      if (left > 0) await wait(left);
      if (reduced()) { splash.remove(); return; }
      actor.talk(0);
      splash.classList.add('is-leaving');
      await actor.hop(56, 640);
      actor.el.animate([
        { transform: 'translateY(0)' }, { transform: 'translateY(30px)', offset: 0.25 }, { transform: `translateY(${-window.innerHeight}px)` }
      ], { duration: 620, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' });
      actor.el.firstElementChild.querySelector('.ka-body').animate([
        { transform: 'scale(1.14,.84)' }, { transform: 'scale(.84,1.3)', offset: 0.3 }, { transform: 'scale(.8,1.4)' }
      ], { duration: 620, fill: 'forwards' });
      await wait(360);
      splash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
      await wait(300);
      splash.remove();
      actor.destroy();
    };
    window.kitoSplash = { finish: leave };
    // Rede de segurança: a abertura nunca prende o app.
    setTimeout(leave, 12000);
  }

  window.kitoActor = { create };
})();
