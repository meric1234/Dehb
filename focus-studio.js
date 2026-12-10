/* =====================================================================
   Odak Not — focus-studio.js
   Çakışmasız S Pen Yan Tuş Desteği ve Akıllı Gemini Kota Yedekleme Koruması.
   (Yüzen sayaç paneli kaldırıldı: sayaç başlıktaki kronometre düğmesinde,
    tüm sesler müzik düğmesinde.)
   ===================================================================== */
'use strict';

(() => {
  if (window.__odakStudioLoaded) return;
  window.__odakStudioLoaded = true;

  const LS_KEY = 'on-focus-studio-v2';
  const loadState = () => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };
  const saveState = (patch) => {
    try {
      const next = Object.assign(loadState(), patch);
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch {}
  };

  /* =========================================================
     1. BİLDİRİM ROZETİ
     ========================================================= */
  const toast = document.createElement('div');
  toast.id = 'os-status-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  document.body.appendChild(toast);

  let toastTimer = null;
  function showToast(msg, duration = 2200) {
    if (!msg) return;
    toast.textContent = msg;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    if (duration > 0) {
      toastTimer = setTimeout(() => toast.classList.remove('visible'), duration);
    }
  }

  /* =========================================================
     2. S PEN YAN TUŞU YEDEK DESTEĞİ (ÇAKIŞMA KORUMALI)
     Ana uygulama (ON.app) aktifse S Pen ayarlarını (Silgi,
     Kement, Geri Al, Asistan) doğrudan ON.app yönetir.
     ========================================================= */
  let barrelEraserActive = false;
  let previousToolBtn = null;

  function hasCorePenHandler() {
    return Boolean(window.ON && window.ON.app && window.ON.settings);
  }

  function findEraserButton() {
    return (
      document.querySelector('[data-tool="eraser"]') ||
      document.querySelector('#eraserBtn, #tool-eraser') ||
      Array.from(document.querySelectorAll('button')).find((b) =>
        /silgi|eraser/i.test(b.title || b.getAttribute('aria-label') || b.textContent)
      )
    );
  }

  function findCurrentActiveToolButton() {
    return (
      document.querySelector('[data-tool].on') ||
      document.querySelector('[data-tool].active') ||
      document.querySelector('.tool-btn.active') ||
      document.querySelector('[data-tool="pen"]')
    );
  }

  function isSPenBarrelPressed(e) {
    if (e.pointerType !== 'pen' && e.pointerType !== 'eraser') return false;
    return (e.buttons & 32) !== 0 || (e.buttons & 2) !== 0 || e.button === 5 || e.pointerType === 'eraser';
  }

  function restorePreviousPen() {
    barrelEraserActive = false;
    toast.classList.remove('visible');
    if (previousToolBtn) {
      previousToolBtn.click();
      previousToolBtn = null;
    }
  }

  window.addEventListener('pointerdown', (e) => {
    if (hasCorePenHandler()) return;
    if (isSPenBarrelPressed(e) && !barrelEraserActive) {
      const eraserBtn = findEraserButton();
      if (eraserBtn) {
        previousToolBtn = findCurrentActiveToolButton();
        if (previousToolBtn === eraserBtn) previousToolBtn = null;
        eraserBtn.click();
        barrelEraserActive = true;
        showToast('S Pen Tuşu: Silgi Modu', 0);
      }
    }
  }, true);

  window.addEventListener('pointermove', (e) => {
    if (hasCorePenHandler()) return;
    if (barrelEraserActive && e.pointerType === 'pen' && !isSPenBarrelPressed(e)) {
      restorePreviousPen();
    }
  }, true);

  window.addEventListener('pointerup', () => {
    if (barrelEraserActive) restorePreviousPen();
  }, true);

  window.addEventListener('pointercancel', () => {
    if (barrelEraserActive) restorePreviousPen();
  }, true);

  /* Gemini 429/503 yedek model mantığı core.js -> ON.geminiFetch içine taşındı. */
})();
