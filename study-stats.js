/* study-stats.js — Ders bazlı çalışma süresi takibi, haftalık özet ve sınava göre günlük öneri modülü.
   ON.registerModule ve ON.bus altyapısı üzerinden app.js'ye dokunmadan çalışır. */
(() => {
  'use strict';
  const ON = window.ON || (window.ON = {});
  const LSK = 'on-study-stats-v1';
  const HUB_KEY = 'on-study-hub-v1';

  const pad2 = n => String(n).padStart(2, '0');
  const dayKey = (ts = Date.now()) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadState() {
    try {
      const raw = localStorage.getItem(LSK);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          sessions: Array.isArray(p.sessions) ? p.sessions : [],
          exams: Array.isArray(p.exams) ? p.exams : []
        };
      }
    } catch {}
    return { sessions: [], exams: [] };
  }

  let state = loadState();
  function saveState() {
    try { localStorage.setItem(LSK, JSON.stringify(state)); } catch {}
  }

  function currentContext() {
    const nb = ON.app?.nb;
    const folders = ON.app?.lib?.folders || [];
    const folder = nb ? folders.find(f => f.id === nb.folderId) : null;
    return {
      notebookId: nb?.id || null,
      notebookTitle: nb?.title || 'Genel',
      folderId: folder?.id || 'general',
      folderName: folder?.name || (nb?.title || 'Genel')
    };
  }

  function addSession({ minutes, folderId, folderName, notebookId, notebookTitle, ts = Date.now() }) {
    const mins = Math.max(1, Math.round(Number(minutes) || 0));
    if (!mins) return null;
    const ctx = currentContext();
    const rec = {
      id: 'ss_' + ts + '_' + Math.random().toString(36).slice(2, 6),
      ts,
      date: dayKey(ts),
      minutes: mins,
      folderId: folderId || ctx.folderId,
      folderName: folderName || ctx.folderName,
      notebookId: notebookId || ctx.notebookId,
      notebookTitle: notebookTitle || ctx.notebookTitle
    };
    state.sessions.push(rec);
    if (state.sessions.length > 500) state.sessions = state.sessions.slice(-500);
    saveState();
    return rec;
  }

  function addExam(course, dateStr) {
    const name = String(course || '').trim();
    const date = String(dateStr || '').trim();
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const rec = { id: 'ex_' + Date.now().toString(36), course: name, date };
    state.exams.push(rec);
    state.exams.sort((a, b) => a.date.localeCompare(b.date));
    saveState();
    return rec;
  }

  function removeExam(id) {
    state.exams = state.exams.filter(x => x.id !== id);
    saveState();
  }

  function getWeeklySummary(nowTs = Date.now()) {
    const days = [];
    const dayMap = new Map();
    const TR_DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    for (let i = 6; i >= 0; i--) {
      const t = nowTs - i * 86400000;
      const k = dayKey(t);
      const item = { date: k, label: TR_DAYS[new Date(t).getDay()], minutes: 0 };
      days.push(item);
      dayMap.set(k, item);
    }

    const byCourse = new Map();
    let weekTotal = 0;
    const todayKey = dayKey(nowTs);
    let todayTotal = 0;

    for (const s of state.sessions) {
      const d = dayMap.get(s.date);
      if (d) {
        d.minutes += s.minutes;
        weekTotal += s.minutes;
        const cKey = s.folderName || s.notebookTitle || 'Genel';
        byCourse.set(cKey, (byCourse.get(cKey) || 0) + s.minutes);
      }
      if (s.date === todayKey) todayTotal += s.minutes;
    }

    const courses = [...byCourse.entries()]
      .map(([name, minutes]) => ({ name, minutes }))
      .sort((a, b) => b.minutes - a.minutes);

    return { days, todayTotal, weekTotal, courses };
  }

  function getStreak(nowTs = Date.now()) {
    const activeDays = new Set(state.sessions.filter(s => s.minutes > 0).map(s => s.date));
    let streak = 0;
    let cursor = nowTs;
    if (!activeDays.has(dayKey(cursor))) cursor -= 86400000;
    while (activeDays.has(dayKey(cursor))) {
      streak++;
      cursor -= 86400000;
    }
    return streak;
  }

  function getDueCardsCount() {
    try {
      const raw = localStorage.getItem(HUB_KEY);
      if (!raw) return 0;
      const hub = JSON.parse(raw);
      const now = Date.now();
      return (hub.cards || []).filter(c => !c.due || c.due <= now).length;
    } catch { return 0; }
  }

  function getRecommendations(nowTs = Date.now()) {
    const summary = getWeeklySummary(nowTs);
    const courseMins = new Map(summary.courses.map(c => [c.name.toLowerCase(), c.minutes]));
    const todayMid = new Date(dayKey(nowTs) + 'T00:00:00').getTime();

    const upcoming = state.exams
      .map(ex => {
        const exMid = new Date(ex.date + 'T00:00:00').getTime();
        const daysLeft = Math.ceil((exMid - todayMid) / 86400000);
        return { ...ex, daysLeft };
      })
      .filter(ex => ex.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const scored = upcoming.map(ex => {
      const studied = courseMins.get(ex.course.toLowerCase()) || 0;
      const urgency = Math.max(1, 30 - Math.min(29, ex.daysLeft));
      const deficit = Math.max(0, 120 - studied) / 30;
      const score = urgency * 2 + deficit;
      let reason = ex.daysLeft === 0 ? 'Sınav bugün!' : `${ex.daysLeft} gün kaldı`;
      reason += studied ? ` • bu hafta ${studied} dk çalışıldı` : ' • bu hafta hiç çalışılmadı';
      return { course: ex.course, daysLeft: ex.daysLeft, studied, score, reason };
    }).sort((a, b) => b.score - a.score);

    return {
      top: scored[0] || null,
      list: scored,
      dueCards: getDueCardsCount()
    };
  }

  /* ---------------- Arayüz ---------------- */
  let dlg = null;

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement('div');
    dlg.id = 'statsDlg';
    dlg.className = 'modal';
    dlg.hidden = true;
    dlg.innerHTML = `
      <div class="modal-card" style="max-width:540px;width:92vw;max-height:86vh;overflow:auto">
        <div class="modal-hd" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h3 style="margin:0;font-size:16px">Çalışma İstatistikleri &amp; Sınav Planı</h3>
          <button type="button" id="stClose" class="ico" aria-label="Kapat" style="font-size:18px">✕</button>
        </div>
        <div id="stBody"></div>
      </div>
    `;
    document.body.appendChild(dlg);
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('#stClose')) closeModal();
    });
    return dlg;
  }

  function openModal() {
    ensureDialog();
    renderModal();
    dlg.hidden = false;
    dlg.classList.add('on');
  }

  function closeModal() {
    if (!dlg) return;
    dlg.classList.remove('on');
    dlg.hidden = true;
  }

  function renderModal() {
    const body = document.getElementById('stBody');
    if (!body) return;
    const sum = getWeeklySummary();
    const streak = getStreak();
    const rec = getRecommendations();
    const ctx = currentContext();
    const maxMin = Math.max(30, ...sum.days.map(d => d.minutes));

    const recHtml = rec.top
      ? `<div style="padding:12px;border-radius:12px;background:color-mix(in srgb,var(--accent,#7B52DB) 16%,transparent);border:1px solid var(--accent,#7B52DB);margin-bottom:14px">
           <div style="font-size:11px;opacity:.8;font-weight:600;text-transform:uppercase;letter-spacing:.04em">Bugün Önerilen Odak</div>
           <div style="font-size:16px;font-weight:700;margin:3px 0">${esc(rec.top.course)}</div>
           <div style="font-size:12px;opacity:.88">${esc(rec.top.reason)}${rec.dueCards ? ` • ${rec.dueCards} tekrar kartı bekliyor` : ''}</div>
         </div>`
      : `<div style="padding:10px 12px;border-radius:12px;border:1px dashed var(--line,rgba(255,255,255,.15));margin-bottom:14px;font-size:12px;opacity:.82">
           Aşağıdan sınav tarihi eklersen sistem kalan gün ve çalışma sürene göre bugün ne çalışman gerektiğini otomatik önerir.${rec.dueCards ? ` (${rec.dueCards} tekrar kartı bekliyor)` : ''}
         </div>`;

    const barsHtml = sum.days.map(d => {
      const h = Math.round((d.minutes / maxMin) * 64);
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
        <span style="font-size:10px;opacity:.75">${d.minutes ? d.minutes + 'd' : ''}</span>
        <div style="width:100%;max-width:28px;height:68px;display:flex;align-items:flex-end;justify-content:center;background:rgba(255,255,255,.04);border-radius:6px;overflow:hidden">
          <div style="width:100%;height:${h}px;background:var(--accent,#7B52DB);border-radius:6px 6px 0 0;transition:height .2s"></div>
        </div>
        <span style="font-size:11px;opacity:.8">${d.label}</span>
      </div>`;
    }).join('');

    const coursesHtml = sum.courses.length
      ? sum.courses.map(c => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--line,rgba(255,255,255,.07));font-size:13px">
            <span>${esc(c.name)}</span>
            <b>${c.minutes} dk</b>
          </div>`).join('')
      : `<div style="font-size:12px;opacity:.7;padding:6px 0">Bu hafta henüz kayıtlı odak seansı yok. Zamanlayıcıyı tamamladığında veya aşağıdan eklediğinde burada görünür.</div>`;

    const examsHtml = state.exams.length
      ? state.exams.map(ex => {
          const dLeft = Math.ceil((new Date(ex.date + 'T00:00:00').getTime() - new Date(dayKey() + 'T00:00:00').getTime()) / 86400000);
          const tag = dLeft < 0 ? 'Geçti' : (dLeft === 0 ? 'Bugün' : `${dLeft} gün`);
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line,rgba(255,255,255,.07));font-size:13px">
            <span><b>${esc(ex.course)}</b> <span style="opacity:.7">(${ex.date} • ${tag})</span></span>
            <button type="button" data-del-exam="${ex.id}" style="font-size:12px;opacity:.75;padding:2px 6px">Sil</button>
          </div>`;
        }).join('')
      : `<div style="font-size:12px;opacity:.7">Henüz sınav tarihi eklenmedi.</div>`;

    body.innerHTML = `
      ${recHtml}
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;text-align:center">
        <div style="padding:10px;border-radius:10px;border:1px solid var(--line,rgba(255,255,255,.1))">
          <div style="font-size:11px;opacity:.75">Bugün</div>
          <div style="font-size:20px;font-weight:700">${sum.todayTotal} dk</div>
        </div>
        <div style="padding:10px;border-radius:10px;border:1px solid var(--line,rgba(255,255,255,.1))">
          <div style="font-size:11px;opacity:.75">Son 7 Gün</div>
          <div style="font-size:20px;font-weight:700">${sum.weekTotal} dk</div>
        </div>
        <div style="padding:10px;border-radius:10px;border:1px solid var(--line,rgba(255,255,255,.1))">
          <div style="font-size:11px;opacity:.75">Seri</div>
          <div style="font-size:20px;font-weight:700">${streak} gün</div>
        </div>
      </div>

      <div style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <b style="font-size:13px">Haftalık Dağılım</b>
          <div style="display:flex;gap:6px">
            <button type="button" data-add-min="15" style="padding:4px 8px;border-radius:7px;border:1px solid var(--line,rgba(255,255,255,.15));font-size:11px">+15 dk (${esc(ctx.folderName)})</button>
            <button type="button" data-add-min="25" style="padding:4px 8px;border-radius:7px;background:var(--accent,#7B52DB);color:#fff;font-size:11px">+25 dk</button>
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:flex-end;padding:8px;border-radius:10px;border:1px solid var(--line,rgba(255,255,255,.08))">${barsHtml}</div>
      </div>

      <div style="margin-bottom:14px">
        <b style="font-size:13px;display:block;margin-bottom:4px">Ders / Defter Bazlı Süreler (7 Gün)</b>
        ${coursesHtml}
      </div>

      <div>
        <b style="font-size:13px;display:block;margin-bottom:6px">Sınav Tarihleri</b>
        <form id="stExamForm" style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">
          <input id="stExamCourse" type="text" placeholder="Ders adı (örn. Termodinamik)" required style="flex:1;min-width:140px;padding:6px 8px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.14));background:rgba(0,0,0,.15);color:inherit;font-size:12px">
          <input id="stExamDate" type="date" required style="padding:6px 8px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.14));background:rgba(0,0,0,.15);color:inherit;font-size:12px">
          <button type="submit" style="padding:6px 12px;border-radius:8px;background:var(--accent,#7B52DB);color:#fff;font-size:12px;font-weight:600">Ekle</button>
        </form>
        ${examsHtml}
      </div>
    `;

    body.querySelectorAll('[data-add-min]').forEach(b => {
      b.onclick = () => {
        addSession({ minutes: +b.dataset.addMin });
        renderModal();
        ON.app?.toast?.(`${b.dataset.addMin} dk çalışma kaydedildi`);
      };
    });
    body.querySelectorAll('[data-del-exam]').forEach(b => {
      b.onclick = () => { removeExam(b.dataset.delExam); renderModal(); };
    });
    const form = document.getElementById('stExamForm');
    if (form) {
      form.onsubmit = e => {
        e.preventDefault();
        const c = document.getElementById('stExamCourse')?.value;
        const d = document.getElementById('stExamDate')?.value;
        if (addExam(c, d)) renderModal();
      };
    }
  }

  function injectButton() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('statsBtn')) return;
    const menuList = document.getElementById('moreMenuList');
    if (menuList) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'more-item';
      btn.id = 'statsBtn';
      btn.innerHTML = `${ON.icon ? ON.icon('target') : ''}<span>Çalışma istatistikleri</span>`;
      btn.onclick = openModal;
      menuList.prepend(btn);
      return;
    }
    const anchor = document.getElementById('studyBtn') || document.getElementById('timerBtn');
    if (!anchor) return;
    const btn = document.createElement('button');
    btn.className = 'ico';
    btn.id = 'statsBtn';
    btn.title = 'Çalışma İstatistikleri & Haftalık Özet';
    btn.setAttribute('aria-label', 'Çalışma İstatistikleri');
    btn.innerHTML = ON.icon ? ON.icon('target') : '📊';
    btn.onclick = openModal;
    anchor.insertAdjacentElement('afterend', btn);
  }

  function init() {
    injectButton();
    if (ON.bus) {
      ON.bus.on('on-timer-done', detail => {
        if (detail?.break) return; // mola çalışma süresi değildir
        const mins = detail?.total || 25;
        addSession({ minutes: mins });
      });
    }
  }

  ON.stats = { addSession, addExam, removeExam, getWeeklySummary, getStreak, getRecommendations, open: openModal, getState: () => state };
  if (ON.registerModule) ON.registerModule({ id: 'study-stats', init });
})();
