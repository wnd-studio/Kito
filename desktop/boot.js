// Tema e cor escolhidos, para a primeira tela não piscar em outra cor.
(() => {
  const saved = window.wndPrefs?.all() || {};
  const root = document.documentElement;
  if (['light', 'dark'].includes(saved['kito.appearance'])) root.dataset.theme = saved['kito.appearance'];
  else root.dataset.theme = 'auto';
  if (/^[a-z]{1,12}$/.test(saved['kito.accent'] || '')) root.dataset.accent = saved['kito.accent'];
})();
