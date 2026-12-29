/* ホーム画面に追加したときにオフラインでも動くようにする（https で公開したときだけ有効）。 */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  const sw = new URL('../sw.js', document.currentScript.src);
  window.addEventListener('load', function () {
    navigator.serviceWorker.register(sw).catch(function () { /* 登録できなくても遊べる */ });
  });
})();
