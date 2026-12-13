// Caminhos relativos: o mesmo build funciona no app nativo, na raiz de um servidor
// e numa subpasta (como o GitHub Pages), que é como o iPhone instala o Kito sem conta Apple paga.
// O movimento (public/motion.js) é o mesmo do PC e fica fora desta pasta.
export default { base: './', server: { fs: { allow: ['..'] } } };
