/* motivation.js — Odak Not motivasyon katmanı
   - Üst çubukta günlük hedef halkası: bugünkü odak dakikası / hedef + 🔥 seri. Dokununca hedef paneli.
   - Sayaç bitince sakin bir kutlama kartı: ne kadar çalışıldı, hedefe ne kaldı, tek dokunuşla mola veya yeni tur.
   Veriyi study-stats.js'ten (ON.stats) okur; kendi verisi yalnızca günlük hedeftir. Dikkat dağıtmamak için
   hareket yok denecek kadar az, ses yok, kart kendiliğinden kapanır. */
'use strict';
(() => {
  const ON = window.ON || (window.ON = {});
  const $ = id => document.getElementById(id);
  const GOAL_KEY = 'on-daily-goal';
  const GOALS = [30, 60, 90, 120, 180];
  const getGoal = () => { const g = parseInt(localStorage.getItem(GOAL_KEY), 10); return g > 0 ? g : 90; };
  const setGoal = g => { try { localStorage.setItem(GOAL_KEY, String(g)); } catch {} };

  const today = () => { try { return ON.stats?.getWeeklySummary?.().todayTotal || 0; } catch { return 0; } };
  const streak = () => { try { return ON.stats?.getStreak?.() || 0; } catch { return 0; } };
  const week = () => { try { return ON.stats?.getWeeklySummary?.().days || []; } catch { return []; } };
  const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)} sa${m % 60 ? ' ' + (m % 60) + ' dk' : ''}` : `${m} dk`);

  // Halka: r yarıçaplı, oran 0..1
  function ring(size, stroke, ratio, done) {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, Math.max(0, ratio)));
    return `<svg class="mv-ring${done ? ' done' : ''}" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
      <circle class="trk" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
      <circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }

  /* ---------------- Üst çubuk halkası ---------------- */
  let pill = null, pop = null;
  function renderPill() {
    if (!pill) return;
    const t = today(), g = getGoal(), s = streak(), done = t >= g;
    pill.innerHTML = `${ring(20, 3, t / g, done)}<b>${fmtMin(t)}</b>${s > 0 ? `<span class="mv-streak">🔥${s}</span>` : ''}`;
    pill.title = `Bugün ${fmtMin(t)} odak · hedef ${fmtMin(g)}${s > 0 ? ` · ${s} gün seri` : ''}`;
    pill.setAttribute('aria-label', pill.title);
    if (pop && !pop.hidden) renderPop();
  }

  function renderPop() {
    const t = today(), g = getGoal(), s = streak(), done = t >= g, days = week();
    const max = Math.max(g, ...days.map(d => d.minutes), 1);
    const left = Math.max(0, g - t);
    pop.innerHTML = `
      <div class="mv-head">
        <div class="mv-big">${ring(84, 8, t / g, done)}<div class="mv-big-t"><b>${fmtMin(t)}</b><small>/ ${fmtMin(g)}</small></div></div>
        <div class="mv-head-t">
          <div class="mv-title">${done ? 'Bugünün hedefi tamam 🎉' : t > 0 ? `Hedefe ${fmtMin(left)} kaldı` : 'Bugün ilk adımı at'}</div>
          <div class="hint small">${s > 0 ? `🔥 ${s} gündür her gün çalışıyorsun` : 'Bir oturum tamamla, serin başlasın'}</div>
        </div>
      </div>
      ${days.length ? `<div class="mv-week" aria-label="Son 7 gün">${days.map((d, i) => `<div class="mv-day${i === days.length - 1 ? ' now' : ''}" title="${d.label}: ${fmtMin(d.minutes)}"><div class="bar"><i style="height:${Math.round(100 * d.minutes / max)}%"${d.minutes >= g ? ' class="hit"' : ''}></i></div><span>${d.label}</span></div>`).join('')}<div class="mv-goal-line" style="bottom:${(16 + 52 * g / max).toFixed(1)}px" title="Günlük hedef"></div></div>` : ''}
      <div class="lbl small">Günlük hedef</div>
      <div class="mv-goals">${GOALS.map(m => `<button type="button" data-goal="${m}" class="${m === g ? 'on' : ''}">${m < 60 ? m + ' dk' : (m / 60).toLocaleString('tr-TR') + ' sa'}</button>`).join('')}</div>
      <div class="row">
        <button type="button" class="btn pri grow" data-mv="start">▶ 25 dk odaklan</button>
        ${ON.stats?.open ? '<button type="button" class="btn" data-mv="stats">Ayrıntılar</button>' : ''}
      </div>
      ${ON.odi?.hidden?.() ? '<button type="button" class="btn ghost mv-odi" data-mv="odi">🤖 Odi’yi geri getir</button>' : ''}`;
  }

  function openPop() {
    if (!pop) return;
    if (!pop.hidden) { pop.hidden = true; return; }
    ON.app?.closePanelsExcept?.('goal');
    renderPop();
    pop.hidden = false;
    const r = pill.getBoundingClientRect();
    pop.style.top = r.bottom + 8 + 'px';
    pop.style.left = Math.max(8, Math.min(r.left - 120, innerWidth - pop.offsetWidth - 8)) + 'px';
  }

  function buildPill() {
    const timerBtn = $('timerBtn');
    if (!timerBtn || $('focusPill')) return;
    pill = document.createElement('button');
    pill.type = 'button'; pill.id = 'focusPill'; pill.className = 'mv-pill';
    timerBtn.insertAdjacentElement('beforebegin', pill);
    pop = document.createElement('div');
    pop.className = 'pop mv-pop'; pop.id = 'goalPop'; pop.dataset.ui = ''; pop.hidden = true;
    document.body.appendChild(pop);
    pill.addEventListener('click', e => { e.stopPropagation(); openPop(); });
    pop.addEventListener('pointerdown', e => e.stopPropagation());
    pop.addEventListener('click', e => {
      e.stopPropagation();
      const gb = e.target.closest('[data-goal]');
      if (gb) { setGoal(+gb.dataset.goal); renderPill(); return; }
      const act = e.target.closest('[data-mv]')?.dataset.mv;
      if (act === 'start') { pop.hidden = true; ON.timer?.start?.(25); }
      if (act === 'stats') { pop.hidden = true; ON.stats.open(); }
      if (act === 'odi') { pop.hidden = true; ON.odi?.show?.(); ON.odi?.open?.(); }
    });
    document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !pill.contains(e.target)) pop.hidden = true; });
    renderPill();
    setInterval(renderPill, 60000); // gün değişimi vb.
  }

  /* ---------------- Kutlama kartı ---------------- */
  const PRAISE = [
    m => `Harika iş! ${m} dakika odaklandın.`,
    m => `${m} dakika tamam. Bu tam olarak ilerleme demek.`,
    m => `Bir oturum daha bitti — ${m} dakika boyunca buradaydın.`,
    m => `Süper! ${m} dakikalık emek hanene yazıldı.`,
    m => `Tebrikler, ${m} dakikayı tamamladın. Küçük adımlar birikir.`
  ];
  let card = null, hideTimer = 0, lastFocus = 25;
  function showCard(html) {
    if (!card) {
      card = document.createElement('div');
      card.id = 'celebrate'; card.className = 'mv-card'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
      document.body.appendChild(card);
      card.addEventListener('pointerdown', e => e.stopPropagation());
      card.addEventListener('click', e => {
        const ob = e.target.closest('[data-odi]');
        if (ob) {
          const html = ON.odi?.cardAction?.(ob.dataset.odi);
          const box = ob.closest('[data-odi-box]');
          if (html && box) box.outerHTML = html;
          clearTimeout(hideTimer); hideTimer = setTimeout(hideCard, 25000);
          return;
        }
        const act = e.target.closest('[data-cb]')?.dataset.cb;
        if (!act) return;
        hideCard();
        if (act === 'break') ON.timer?.start?.(5, { break: true });
        if (act === 'again') ON.timer?.start?.(lastFocus);
      });
    }
    card.innerHTML = html;
    card.classList.remove('out');
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add('in'));
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideCard, 25000);
  }
  function hideCard() {
    if (!card) return;
    clearTimeout(hideTimer);
    card.classList.remove('in');
    setTimeout(() => { if (card && !card.classList.contains('in')) card.hidden = true; }, 260);
  }

  function onDone(detail) {
    // study-stats oturumu kaydettikten sonra oku
    setTimeout(() => {
      renderPill();
      const close = '<button type="button" class="mv-x" data-cb="close" aria-label="Kapat">×</button>';
      if (detail?.break) {
        showCard(`${close}<div class="mv-card-ic">☕</div><div class="mv-card-b">
          <div class="mv-card-t">Mola bitti. Hazırsan devam edelim.</div>
          <div class="hint small">Bugün ${fmtMin(today())} odaklandın.</div>
          <div class="row"><button type="button" class="btn pri" data-cb="again">▶ Başla (${lastFocus} dk)</button><button type="button" class="btn" data-cb="close">Sonra</button></div></div>`);
        return;
      }
      const m = detail?.total || 25; lastFocus = m;
      const t = today(), g = getGoal(), done = t >= g, justHit = done && t - m < g;
      const sub = justHit ? '🎉 Günlük hedefine ulaştın! Bugünlük kendinle gurur duyabilirsin.'
        : done ? `Bugün ${fmtMin(t)} — hedefin çoktan aşıldı.`
        : `Bugün ${fmtMin(t)} · hedefe ${fmtMin(g - t)} kaldı.`;
      showCard(`${close}<div class="mv-card-ring">${ring(56, 6, t / g, done)}<span>${Math.min(100, Math.round(100 * t / g))}%</span></div><div class="mv-card-b">
        <div class="mv-card-t">${PRAISE[Math.floor(Math.random() * PRAISE.length)](m)}</div>
        <div class="hint small">${sub}</div>
        ${ON.odi?.cardExtra?.(detail) || ''}
        <div class="row"><button type="button" class="btn" data-cb="break">☕ 5 dk mola</button><button type="button" class="btn pri" data-cb="again">▶ Bir tur daha (${m} dk)</button></div></div>`);
    }, 50);
  }

  ON.celebrate = { show: onDone, hide: hideCard };
  ON.motivation = { today, goal: getGoal, streak, refresh: () => renderPill() };

  function init() {
    buildPill();
    if (ON.bus) ON.bus.on('on-timer-done', onDone);
    else window.addEventListener('on-timer-done', e => onDone(e.detail));
    window.addEventListener('on-timer-start', hideCard);
  }
  if (ON.registerModule) ON.registerModule({ id: 'motivation', init });
  else document.addEventListener('DOMContentLoaded', init);
})();
