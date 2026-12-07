/* Odak Not — boot-guard.js
   Uygulama açılışta çökerse boş ekran yerine hatayı gösterir ve "önbelleği temizle" düğmesi sunur.
   Defterlere / kayıtlı verilere DOKUNMAZ (yalnızca servis çalışanı ve önbelleği temizler). */
(function () {
  var errs = [];
  var bar = null;

  function show() {
    if (bar || !document.body) return;
    bar = document.createElement('div');
    bar.id = 'bootGuard';
    bar.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483000;background:#2A1216;color:#FFE4E8;border:1px solid #E5586F;border-radius:12px;padding:12px;font:13px/1.45 system-ui,sans-serif;max-height:45vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    document.body.appendChild(bar);
    paint();
  }
  function paint() {
    if (!bar) return;
    var list = errs.slice(-4).map(function (e) { return '<div style="margin:4px 0;word-break:break-word">• ' + e.replace(/</g, '&lt;') + '</div>'; }).join('');
    bar.innerHTML = '<b>Uygulama tam yüklenemedi.</b> Defterlerin silinmedi.' + list +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
      '<button id="bgFix" style="padding:8px 12px;border-radius:9px;border:0;background:#E5586F;color:#fff;font-weight:600">Önbelleği temizle ve yenile</button>' +
      '<button id="bgCopy" style="padding:8px 12px;border-radius:9px;border:1px solid #E5586F;background:transparent;color:inherit">Hatayı kopyala</button>' +
      '<button id="bgHide" style="padding:8px 12px;border-radius:9px;border:1px solid #6B3A44;background:transparent;color:inherit">Gizle</button></div>';
    bar.querySelector('#bgFix').onclick = function () {
      var jobs = [];
      try { if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); })); } catch (e) {}
      try { if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); })); } catch (e) {}
      Promise.all(jobs).catch(function () {}).then(function () { location.reload(); });
    };
    bar.querySelector('#bgCopy').onclick = function () {
      var t = errs.join('\n') + '\n' + navigator.userAgent;
      try { navigator.clipboard.writeText(t); bar.querySelector('#bgCopy').textContent = 'Kopyalandı'; } catch (e) { bar.querySelector('#bgCopy').textContent = 'Kopyalanamadı'; }
    };
    bar.querySelector('#bgHide').onclick = function () { bar.remove(); bar = null; };
  }
  function add(msg) { errs.push(msg); if (document.body) show(); else document.addEventListener('DOMContentLoaded', show); paint(); }

  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) {
      var u = e.target.src || e.target.href;
      if (/\.(js|css)(\?|$)/.test(u) && u.indexOf(location.origin) === 0) add('Dosya yüklenemedi: ' + u.replace(location.origin, ''));
      return;
    }
    add((e.message || 'Hata') + (e.filename ? ' — ' + e.filename.split('/').pop() + ':' + e.lineno : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason; add('Söz hatası: ' + ((r && (r.message || r.name)) || String(r)));
  });

  // 7 sn sonra araç çubuğu hâlâ çizilmediyse açılış yarıda kalmıştır
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (!document.querySelector('#tools svg')) add('Açılış tamamlanmadı: araç çubuğu çizilemedi (yukarıdaki hata varsa asıl neden odur).');
    }, 7000);
  });
})();
