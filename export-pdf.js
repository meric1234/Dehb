/* export-pdf.js — Defter / sayfa / klasör PDF dışa aktarma modülü (jsPDF). */
(() => {
  'use strict';
  const ON = window.ON || (window.ON = {});
  const { Geo, LS } = ON;
  const $ = id => document.getElementById(id);

  let exportCancel = false, exportScope = 'nb', exportQ = 2;

  function regionsOf(data, onlyPage = null) {
    const nb = data.nb;
    if (nb.mode !== 'infinite') {
      return data.layout.map((L, i) => ({ i, rect: { x: L.x, y: L.y, w: L.w, h: L.h } })).filter(r => onlyPage == null || r.i === onlyPage);
    }
    let b = null;
    for (const list of data.pages) for (const s of list) if (s.pts) b = Geo.union(b, s.bbox);
    for (const o of nb.objects) b = Geo.union(b, { minX: o.x, minY: o.y, maxX: o.x + o.w, maxY: o.y + (o.h || 60) });
    for (const c of nb.cards) b = Geo.union(b, { minX: c.x, minY: c.y, maxX: c.x + c.w, maxY: c.y + c.h });
    if (!b) return [];
    b = Geo.expand(b, 40);
    const w = Math.max(ON.A4.w, b.maxX - b.minX), h = w * 1.4142, out = [];
    for (let y = b.minY; y < b.maxY; y += h) out.push({ i: 0, rect: { x: b.minX, y, w, h } });
    return out;
  }

  function init() {
    const app = ON.app;
    if (!app) return;

    const expBtn = $('exportBtn');
    if (expBtn) {
      expBtn.onclick = () => {
        if (!app.nb) return;
        $('expMsg').textContent = '';
        $('expProg').hidden = true;
        $('expGo').disabled = false;
        $('expPrint').checked = LS.get('on-exp-print', true);
        app.openModal('exportDlg');
      };
    }

    $('expScope')?.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      exportScope = b.dataset.v;
      $('expScope').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    });

    $('expQ')?.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      exportQ = +b.dataset.v;
      $('expQ').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    });

    const cancelBtn = $('expCancel');
    if (cancelBtn) cancelBtn.onclick = () => { exportCancel = true; app.closeModal('exportDlg'); };

    const printChk = $('expPrint');
    if (printChk) printChk.onchange = () => LS.set('on-exp-print', printChk.checked);

    const goBtn = $('expGo');
    if (goBtn) {
      goBtn.onclick = async () => {
        if (!window.jspdf) {
          $('expMsg').textContent = 'PDF oluşturucu yüklenemedi. İnternet bağlantısını kontrol et.';
          return;
        }
        exportCancel = false;
        goBtn.disabled = true;
        $('expProg').hidden = false;
        const bar = $('expProg').firstElementChild, msg = $('expMsg');
        const print = $('expPrint').checked, cards = $('expCards').checked;
        await app.saveNow();
        const targets = exportScope === 'folder'
          ? app.notebooks.filter(n => n.folderId === app.nb.folderId).sort((a, b) => a.created - b.created)
          : [app.nb];
        const { jsPDF } = window.jspdf;
        let pdf = null, count = 0;
        try {
          for (const nb of targets) {
            msg.textContent = `“${nb.title}” hazırlanıyor…`;
            const data = nb.id === app.nb.id ? app.liveData() : await app.loadNotebookData(nb);
            const regs = regionsOf(data, exportScope === 'page' ? app.currentPage() : null);
            for (let k = 0; k < regs.length; k++) {
              if (exportCancel) throw new Error('İptal edildi');
              const { rect } = regs[k];
              const scale = Math.min(exportQ, 4000 / Math.max(1, rect.w, rect.h));
              const canvas = await app.renderRegion(data, rect, scale, { print, cards });
              const wpt = rect.w * 0.75, hpt = rect.h * 0.75, ori = wpt > hpt ? 'l' : 'p';
              if (!pdf) pdf = new jsPDF({ unit: 'pt', format: [wpt, hpt], orientation: ori, compress: true });
              else pdf.addPage([wpt, hpt], ori);
              pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, wpt, hpt);
              canvas.width = canvas.height = 0;
              count++;
              bar.style.width = Math.round(100 * (k + 1) / regs.length) + '%';
              msg.textContent = `“${nb.title}” — sayfa ${k + 1}/${regs.length}`;
              await new Promise(r => setTimeout(r));
            }
            if (data.engine && !data.live) data.engine.destroy();
          }
          if (!pdf) { msg.textContent = 'Dışa aktarılacak içerik yok.'; return; }
          const name = (exportScope === 'folder'
            ? (app.lib.folders.find(f => f.id === app.nb.folderId)?.name || 'Ders')
            : app.nb.title).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);
          pdf.setProperties({ title: name, creator: 'Odak Not' });
          pdf.save(name + '.pdf');
          msg.textContent = `${count} sayfalık PDF indirildi.`;
        } catch (err) {
          msg.textContent = 'Dışa aktarma durdu: ' + (err.message || err);
        } finally {
          goBtn.disabled = false;
        }
      };
    }
  }

  if (ON.registerModule) ON.registerModule({ id: 'export-pdf', init });
})();
