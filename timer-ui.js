/* timer-ui.js — Üst çubuk odak zamanlayıcısı (geri sayım + kronometre + ses kısayolu). */
(() => {
  'use strict';
  const ON = window.ON || (window.ON = {});
  const { LS } = ON;
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let timer = LS.get('on-timer', null);
  let timerTab = timer?.kind === 'sw' ? 'sw' : 'cd';
  let chimedFor = 0;

  const fmtClock = ms => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  };

  function emit(ev, detail) {
    if (ON.bus) ON.bus.emit(ev, detail);
    else window.dispatchEvent(new CustomEvent(ev, { detail }));
  }

  function renderTimer() {
    const btn = $('timerBtn'), bar = $('timerBar')?.firstElementChild;
    if (!btn) return;
    btn.classList.remove('done');
    const txtEl = $('timerTxt');
    if (!timer) {
      if (txtEl) txtEl.textContent = '';
      if (bar) bar.style.width = '0';
      const liveEl = $('tmLive');
      if (liveEl) liveEl.textContent = timerTab === 'sw' ? '00:00' : '25:00';
      return;
    }
    if (timer.kind === 'sw') {
      const elapsed = timer.paused ? timer.elapsed : (timer.elapsed + (Date.now() - timer.started));
      const txt = fmtClock(elapsed);
      if (txtEl) txtEl.textContent = txt;
      if (bar) bar.style.width = ((elapsed % 3600000) / 36000).toFixed(1) + '%';
      const liveEl = $('tmLive');
      if (liveEl) liveEl.textContent = txt;
      return;
    }
    const left = timer.paused ? timer.rem : (timer.end - Date.now());
    if (left <= 0) {
      if (txtEl) txtEl.textContent = 'Mola';
      btn.classList.add('done');
      if (bar) bar.style.width = '100%';
      const liveEl = $('tmLive');
      if (liveEl) liveEl.textContent = '00:00';
      if (chimedFor !== timer.end) {
        chimedFor = timer.end;
        if (ON.chime) ON.chime();
        emit('on-timer-done', { total: timer.total, break: !!timer.brk, notebookId: ON.app?.nb?.id || null });
        if (!ON.celebrate) ON.app?.toast?.('Odak süresi tamamlandı — kısa bir mola ver', 3200);
      }
      return;
    }
    const txt = fmtClock(left);
    if (txtEl) txtEl.textContent = txt;
    if (bar) bar.style.width = (100 * (1 - left / (timer.total * 60000))).toFixed(1) + '%';
    const liveEl = $('tmLive');
    if (liveEl) liveEl.textContent = txt;
  }

  // opts.break: mola sayacı (istatistiklere çalışma süresi olarak yazılmaz)
  function startTimer(min, opts = {}) {
    min = clamp(Math.round(min) || 25, 1, 180);
    timer = { kind: 'cd', end: Date.now() + min * 60000, total: min, paused: false, brk: !!opts.break };
    chimedFor = 0;
    LS.set('on-timer', timer);
    renderTimer();
    buildTimerPop();
    emit('on-timer-start', { min, break: !!opts.break, notebookId: ON.app?.nb?.id || null });
    ON.app?.toast?.(opts.break ? `${min} dakikalık mola başladı` : `${min} dakikalık odak sayacı başladı`);
  }

  function togglePauseTimer() {
    if (!timer) {
      if (timerTab === 'sw') {
        timer = { kind: 'sw', started: Date.now(), elapsed: 0, paused: false };
        LS.set('on-timer', timer);
        renderTimer();
        buildTimerPop();
      } else {
        startTimer(25);
      }
      return;
    }
    if (timer.kind === 'sw') {
      if (timer.paused) { timer.started = Date.now(); timer.paused = false; }
      else { timer.elapsed += Date.now() - timer.started; timer.paused = true; }
    } else {
      if (timer.paused) { timer.end = Date.now() + timer.rem; timer.paused = false; }
      else { timer.rem = Math.max(0, timer.end - Date.now()); timer.paused = true; }
    }
    LS.set('on-timer', timer);
    renderTimer();
    buildTimerPop();
  }

  function resetTimerAll() {
    timer = null;
    LS.set('on-timer', null);
    renderTimer();
    buildTimerPop();
  }

  function buildTimerPop() {
    const pop = $('timerPop');
    if (!pop) return;
    const isSw = timerTab === 'sw';
    const running = timer && !timer.paused && (timer.kind === 'sw' || timer.end > Date.now());
    const curVal = !timer ? (isSw ? '00:00' : '25:00') : (timer.kind === 'sw'
      ? fmtClock(timer.paused ? timer.elapsed : timer.elapsed + (Date.now() - timer.started))
      : fmtClock(Math.max(0, timer.paused ? timer.rem : timer.end - Date.now())));
    const M = window.ON && window.ON.music;
    const curSnd = M ? M.current() : null;
    const quickSnd = [['off', 'Sessiz'], ['brown', 'Brown'], ['rain', 'Yağmur'], ['lofi', 'Lo-Fi']];

    pop.style.width = '276px';
    pop.innerHTML = `
      <div style="display:flex;gap:4px;margin-bottom:10px;background:rgba(255,255,255,.04);padding:3px;border-radius:10px">
        <button type="button" data-tmode="cd" style="flex:1;padding:6px;border-radius:8px;font-size:12px;font-weight:600;background:${!isSw ? 'var(--accent,#7B52DB)' : 'transparent'};color:${!isSw ? '#fff' : 'inherit'}">Geri sayım</button>
        <button type="button" data-tmode="sw" style="flex:1;padding:6px;border-radius:8px;font-size:12px;font-weight:600;background:${isSw ? 'var(--accent,#7B52DB)' : 'transparent'};color:${isSw ? '#fff' : 'inherit'}">Kronometre</button>
      </div>
      <div style="text-align:center;padding:6px 0 10px">
        <div id="tmLive" style="font-variant-numeric:tabular-nums;font-size:28px;font-weight:700;letter-spacing:.03em">${curVal}</div>
      </div>
      ${!isSw ? `
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:8px">
          ${[15, 25, 45, 60].map(m => `<button type="button" data-min="${m}" style="padding:6px 0;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.1));font-size:12px;font-weight:600">${m} dk</button>`).join('')}
        </div>
        <div style="display:flex;gap:6px;margin-bottom:10px">
          <input id="tmCustomIn" type="number" min="1" max="180" placeholder="Özel dk" style="flex:1;min-width:0;padding:6px 8px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.12));background:rgba(0,0,0,.2);color:inherit;font-size:12px">
          <button type="button" id="tmCustomGo" style="padding:6px 12px;border-radius:8px;background:var(--accent,#7B52DB);color:#fff;font-size:12px;font-weight:600">Başlat</button>
        </div>
      ` : ''}
      <div style="display:flex;gap:6px;margin-bottom:12px">
        <button type="button" id="tmToggle" style="flex:1;padding:7px;border-radius:8px;background:var(--accent,#7B52DB);color:#fff;font-size:12px;font-weight:600">${running ? 'Duraklat' : (timer ? 'Devam et' : 'Başlat')}</button>
        <button type="button" id="timerStop" style="padding:7px 12px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.12));font-size:12px">Sıfırla</button>
      </div>
      <div style="border-top:1px solid var(--line,rgba(255,255,255,.08));padding-top:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:11px;opacity:.75">
          <span>Odak sesi</span>
          <button type="button" id="tmMore" style="font-size:11px;opacity:.9;text-decoration:underline">Tüm sesler…</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px">
          ${quickSnd.map(([id, lbl]) => { const on = (id === 'off' ? !curSnd : curSnd === id); return `<button type="button" data-msnd="${id}" style="padding:5px 2px;border-radius:7px;font-size:11px;border:1px solid ${on ? 'var(--accent,#7B52DB)' : 'var(--line,rgba(255,255,255,.1))'};background:${on ? 'color-mix(in srgb, var(--accent,#7B52DB) 22%, transparent)' : 'transparent'}">${lbl}</button>`; }).join('')}
        </div>
      </div>
    `;
  }

  function init() {
    const btn = $('timerBtn');
    const pop = $('timerPop');
    if (btn) {
      btn.onclick = e => {
        e.stopPropagation();
        if (timer && timer.kind === 'cd' && !timer.paused && timer.end <= Date.now()) {
          resetTimerAll();
          return;
        }
        const opening = pop.hidden;
        ON.app?.closePanelsExcept?.('timer');
        pop.hidden = !opening;
        if (!pop.hidden) {
          buildTimerPop();
          const r = btn.getBoundingClientRect();
          pop.style.top = r.bottom + 8 + 'px';
          pop.style.left = clamp(r.left - 110, 8, innerWidth - 292) + 'px';
          pop.style.right = 'auto';
        }
      };
    }
    if (pop) {
      pop.addEventListener('pointerdown', e => e.stopPropagation());
      pop.onclick = e => {
        const modeBtn = e.target.closest('[data-tmode]');
        if (modeBtn) {
          timerTab = modeBtn.dataset.tmode;
          if (timer && timer.kind !== timerTab) resetTimerAll();
          else buildTimerPop();
          return;
        }
        const minBtn = e.target.closest('[data-min]');
        if (minBtn) { timerTab = 'cd'; startTimer(+minBtn.dataset.min); return; }
        if (e.target.closest('#tmCustomGo')) {
          const v = +$('tmCustomIn')?.value;
          if (v > 0) { timerTab = 'cd'; startTimer(v); }
          return;
        }
        if (e.target.closest('#tmToggle')) { togglePauseTimer(); return; }
        if (e.target.closest('#timerStop')) { resetTimerAll(); return; }
        const mBtn = e.target.closest('[data-msnd]');
        if (mBtn) {
          const M = window.ON && window.ON.music, k = mBtn.dataset.msnd;
          if (M) { if (k === 'off') M.stop(); else M.start(k); }
          setTimeout(buildTimerPop, 60);
          return;
        }
        if (e.target.closest('#tmMore')) {
          pop.hidden = true;
          const M = window.ON && window.ON.music;
          if (M) M.open();
          return;
        }
      };
    }
    renderTimer();
    setInterval(renderTimer, 1000);
  }

  ON.timer = { start: startTimer, pause: togglePauseTimer, reset: resetTimerAll, render: renderTimer, getState: () => timer };
  if (ON.registerModule) ON.registerModule({ id: 'timer-ui', init });
})();
