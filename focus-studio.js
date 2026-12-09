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

  /* =========================================================
     5. GEMINI API KOTA (429 / 503) AKILLI YEDEKLEME KORUMASI
     (ON.gemini zaten kendi canlı model keşfini yönetiyorsa
      çift istek atmamak için yalnızca harici çağrıları korur)
     ========================================================= */
  const SAFE_FALLBACK_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest'
  ];

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input?.url || '';
    const isGeminiCall =
      urlStr.includes('generativelanguage.googleapis.com') &&
      urlStr.includes(':generateContent');

    // ON.gemini kendi gelişmiş kuyruk ve canlı model keşfine sahipse araya girme
    if (!isGeminiCall || (window.ON && window.ON.AI && window.ON.AI.busy)) {
      return originalFetch(input, init);
    }

    let response = await originalFetch(input, init);
    if (response.status !== 429 && response.status !== 503) {
      return response;
    }

    for (const model of SAFE_FALLBACK_MODELS) {
      const nextUrl = urlStr.replace(/\/models\/[^:?]+:generateContent/, `/models/${model}:generateContent`);
      if (nextUrl === urlStr) continue;

      showToast(`Model yoğun, yedek modele geçiliyor: ${model}`, 2200);
      response = await originalFetch(nextUrl, init);
      if (response.ok) return response;
      if (response.status !== 429 && response.status !== 503) return response;
    }

    return response;
  };
})();