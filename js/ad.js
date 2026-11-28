/* 推荐内容片段载入：LongerMC 推荐卡由 mc.longer.xin 以 iframe 提供，
   本站不再维护推荐卡样式与状态脚本。 */
(function () {
  'use strict';

  // 先挂监听再插入 iframe，避免嵌入页先上报高度时错过消息
  window.addEventListener('message', function (e) {
    if (e.origin !== 'https://mc.longer.xin') return;
    var d = e.data;
    if (!d || d.type !== 'lmc-embed-height' || typeof d.height !== 'number') return;
    var frame = document.querySelector('iframe[data-lmc-embed]');
    if (frame) frame.style.height = Math.ceil(d.height) + 'px';
  });

  fetch('/partials/ad.html')
    .then(function (r) { return r.text(); })
    .then(function (html) {
      var host = document.getElementById('ad');
      if (host) host.innerHTML = html;
    })
    .catch(function (err) { console.error('Error loading ad:', err); });
})();
