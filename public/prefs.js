// No aplicativo Windows o servidor local usa uma porta nova a cada abertura, e o localStorage
// se perde com ela. As preferências "kito.*" ficam num arquivo e voltam antes do app.js.
(() => {
  const saved = window.wndPrefs;
  if (!saved) return; // no navegador o localStorage já basta
  try {
    for (const [key, value] of Object.entries(saved.all() || {})) localStorage.setItem(key, value);
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      original.call(this, key, value);
      if (this === localStorage && String(key).startsWith('kito.')) saved.set(String(key), String(value));
    };
  } catch { /* sem armazenamento, o app segue com os padrões */ }
})();
