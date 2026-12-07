/* =====================================================================
   Odak Not — focus-studio.js
   Yüzen Odak Stüdyosu Paneli (Geri Sayım + Kronometre + Web Audio API
   Odak Sesleri + Yerel MP3 Oynatıcı), Çakışmasız S Pen Yan Tuş Desteği
   ve Akıllı Gemini Kota Yedekleme Koruması.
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
     3. PAYLAŞILAN WEB AUDIO API MOTORU & CHIME
     ========================================================= */
  let sharedAudioCtx = null;
  let masterGain = null;
  let activeAudioNodes = [];
  let currentSoundType = 'off';
  let currentVolume = typeof loadState().volume === 'number' ? loadState().volume : 0.35;

  const localAudioEl = new Audio();
  localAudioEl.loop = true;
  localAudioEl.preload = 'auto';
  let localObjectUrl = null;

  function ensureAudioCtx() {
    try {
      if (!sharedAudioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        sharedAudioCtx = new Ctx();
      }
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
      }
      return sharedAudioCtx;
    } catch {
      return null;
    }
  }

  function stopFocusSound() {
    try {
      localAudioEl.pause();
    } catch {}
    if (masterGain && sharedAudioCtx) {
      try {
        masterGain.gain.setTargetAtTime(0.0001, sharedAudioCtx.currentTime, 0.03);
      } catch {}
    }
    const nodesToClean = activeAudioNodes.slice();
    activeAudioNodes = [];
    masterGain = null;
    setTimeout(() => {
      nodesToClean.forEach((node) => {
        try { node.stop?.(); } catch {}
        try { node.disconnect?.(); } catch {}
      });
    }, 60);
  }

  const soundScale = (t) => (t === 'gamma' || t === 'theta') ? 0.22 : (t === 'rain' ? 2.2 : 0.45);

  function applyVolume(vol) {
    currentVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    saveState({ volume: currentVolume });
    localAudioEl.volume = currentVolume;
    if (masterGain && sharedAudioCtx) {
      const scale = soundScale(currentSoundType);
      try {
        masterGain.gain.setTargetAtTime(currentVolume * scale, sharedAudioCtx.currentTime, 0.04);
      } catch {}
    }
  }

  function startSynthSound(type) {
    stopFocusSound();
    currentSoundType = type;
    const ctx = ensureAudioCtx();
    if (!ctx) {
      showToast('Tarayıcı ses motorunu desteklemiyor');
      return;
    }

    const gain = ctx.createGain();
    const scale = soundScale(type);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.setTargetAtTime(currentVolume * scale, ctx.currentTime, 0.08);
    gain.connect(ctx.destination);
    masterGain = gain;
    activeAudioNodes.push(gain);

    if (type === 'gamma' || type === 'theta') {
      const diffHz = type === 'gamma' ? 40 : 6;
      const baseHz = type === 'gamma' ? 200 : 180;
      const merger = ctx.createChannelMerger(2);
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.frequency.value = baseHz;
      oscR.frequency.value = baseHz + diffHz;
      oscL.connect(merger, 0, 0);
      oscR.connect(merger, 0, 1);
      merger.connect(gain);
      oscL.start();
      oscR.start();
      activeAudioNodes.push(oscL, oscR, merger);
      return;
    }

    const bufferSize = 3 * ctx.sampleRate;
    const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (type === 'brown') {
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.1;
        }
      } else {
        // Yumuşak doğal yağmur dokusu (Voss-McCartney / Pink Noise yaklaşımı)
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        }
      }
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = type === 'brown' ? 260 : 6000;
    filter.Q.value = 0.7;

    if (type === 'brown') {
      noise.connect(filter).connect(gain);
      noise.start();
      activeAudioNodes.push(noise, filter);
    } else {
      // Yağmur: alçak frekansları kes (tablet hoparlörü zaten çalamaz), tıslama bandını öne çıkar
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 400;
      hp.Q.value = 0.7;
      noise.connect(hp).connect(filter).connect(gain);
      noise.start();
      activeAudioNodes.push(noise, hp, filter);
    }
  }

  function playChime() {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 akor arpeji
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = ctx.currentTime + idx * 0.13;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.15, t0 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 1.15);
      });
    } catch {}
  }

  /* =========================================================
     4. GERİ SAYIM (MM:SS) + KRONOMETRE + YÜZEN STÜDYO PANELİ
     ========================================================= */
  const saved = loadState();
  const dock = document.createElement('div');
  dock.id = 'odak-studio-dock';
  dock.setAttribute('data-ui', '1');
  if (saved.collapsed) dock.classList.add('is-collapsed');

  dock.innerHTML = `
    <button type="button" class="os-grip" id="os-grip" title="Sürükle: Taşı · Çift tıkla: Sıfırla" aria-label="Paneli taşı">⋮⋮</button>
    <div class="os-tabs os-collapsible">
      <button type="button" class="os-tab active" data-os-mode="countdown">Sayaç</button>
      <button type="button" class="os-tab" data-os-mode="stopwatch">Kronometre</button>
    </div>
    <button type="button" id="os-time-readout" title="Duraklatılmışken tıkla: Hızlı süre seç (15/25/45/60 dk)">25:00</button>
    <button type="button" class="os-btn os-collapsible" id="os-minus-btn" title="5 dk azalt">-5d</button>
    <button type="button" class="os-btn os-collapsible" id="os-plus-btn" title="5 dk artır">+5d</button>
    <button type="button" class="os-btn primary" id="os-start-btn">Başlat</button>
    <button type="button" class="os-btn os-collapsible" id="os-reset-btn">Sıfırla</button>
    <div class="os-divider os-collapsible"></div>
    <select id="os-sound-select" class="os-collapsible" title="Odak Sesi" aria-label="Odak Sesi">
      <option value="off">Ses: Kapalı</option>
      <option value="brown">Brown Noise (Derin)</option>
      <option value="gamma">40 Hz Gamma Odak</option>
      <option value="theta">6 Hz Theta Okuma</option>
      <option value="rain">Yumuşak Yağmur</option>
      <option value="local">Kendi MP3 Dosyan…</option>
    </select>
    <input type="range" id="os-vol-range" class="os-collapsible" min="0" max="1" step="0.05" value="${currentVolume}" title="Ses seviyesi" aria-label="Ses seviyesi" />
    <input type="file" id="os-local-audio" accept="audio/*,.mp3,.m4a,.wav,.ogg" hidden />
    <button type="button" class="os-btn os-collapse-btn" id="os-collapse-btn" title="Paneli daralt / genişlet" aria-label="Paneli daralt veya genişlet">${saved.collapsed ? '▸' : '▾'}</button>
    <button type="button" class="os-btn os-close-btn" id="os-close-btn" title="Paneli gizle (üstteki düğmeden tekrar açılır)" aria-label="Paneli gizle">✕</button>
  `;
  if (saved.hidden) dock.hidden = true;
  document.body.appendChild(dock);

  const readout = document.getElementById('os-time-readout');
  const startBtn = document.getElementById('os-start-btn');
  const resetBtn = document.getElementById('os-reset-btn');
  const minusBtn = document.getElementById('os-minus-btn');
  const plusBtn = document.getElementById('os-plus-btn');
  const soundSelect = document.getElementById('os-sound-select');
  const volRange = document.getElementById('os-vol-range');
  const fileInput = document.getElementById('os-local-audio');
  const collapseBtn = document.getElementById('os-collapse-btn');
  const gripBtn = document.getElementById('os-grip');

  let mode = saved.mode === 'stopwatch' ? 'stopwatch' : 'countdown';
  let isRunning = false;
  let intervalId = null;
  let targetDurationMs = Number(saved.targetDurationMs) || 25 * 60 * 1000;
  let remainingMs = typeof saved.remainingMs === 'number' ? saved.remainingMs : targetDurationMs;
  let elapsedMs = Number(saved.elapsedMs) || 0;
  let lastTick = 0;

  if (saved.isRunning && typeof saved.savedAt === 'number') {
    const awayMs = Math.max(0, Date.now() - saved.savedAt);
    if (mode === 'countdown') {
      remainingMs = Math.max(0, remainingMs - awayMs);
    } else {
      elapsedMs += awayMs;
    }
  }

  function formatDuration(ms, ceilMode = true) {
    const rawSec = ms / 1000;
    const totalSec = Math.max(0, ceilMode ? Math.ceil(rawSec) : Math.floor(rawSec));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function persistTimer() {
    saveState({
      mode,
      targetDurationMs,
      remainingMs,
      elapsedMs,
      isRunning,
      savedAt: Date.now()
    });
  }

  function syncModeUI() {
    dock.querySelectorAll('.os-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.osMode === mode);
    });
    const showStep = mode === 'countdown';
    minusBtn.style.display = showStep ? '' : 'none';
    plusBtn.style.display = showStep ? '' : 'none';
  }

  function renderClock() {
    if (mode === 'countdown') {
      readout.textContent = formatDuration(remainingMs, true);
    } else {
      readout.textContent = formatDuration(elapsedMs, false);
    }
    readout.classList.toggle('is-running', isRunning);
    startBtn.textContent = isRunning ? 'Duraklat' : 'Başlat';
  }

  function tick() {
    const now = Date.now();
    const delta = Math.max(0, now - lastTick);
    lastTick = now;

    if (mode === 'countdown') {
      remainingMs -= delta;
      if (remainingMs <= 0) {
        remainingMs = 0;
        stopTimer();
        playChime();
        showToast('Odak süresi tamamlandı! Kısa bir mola ver.', 4200);
        return;
      }
    } else {
      elapsedMs += delta;
    }
    renderClock();
  }

  function startTimer() {
    if (isRunning) return;
    if (mode === 'countdown' && remainingMs <= 0) remainingMs = targetDurationMs;
    isRunning = true;
    lastTick = Date.now();
    clearInterval(intervalId);
    intervalId = setInterval(tick, 250);
    persistTimer();
    renderClock();
  }

  function stopTimer() {
    if (isRunning) {
      tick();
    }
    isRunning = false;
    clearInterval(intervalId);
    intervalId = null;
    persistTimer();
    renderClock();
  }

  syncModeUI();
  renderClock();
  if (saved.isRunning && (mode === 'stopwatch' || remainingMs > 0)) {
    startTimer();
  }

  startBtn.addEventListener('click', () => (isRunning ? stopTimer() : startTimer()));

  resetBtn.addEventListener('click', () => {
    stopTimer();
    remainingMs = targetDurationMs;
    elapsedMs = 0;
    persistTimer();
    renderClock();
  });

  minusBtn.addEventListener('click', () => {
    stopTimer();
    targetDurationMs = Math.max(5 * 60 * 1000, targetDurationMs - 5 * 60 * 1000);
    remainingMs = targetDurationMs;
    persistTimer();
    renderClock();
  });

  plusBtn.addEventListener('click', () => {
    stopTimer();
    targetDurationMs = Math.min(180 * 60 * 1000, targetDurationMs + 5 * 60 * 1000);
    remainingMs = targetDurationMs;
    persistTimer();
    renderClock();
  });

  readout.addEventListener('click', () => {
    if (isRunning || mode !== 'countdown') return;
    const presets = [15, 25, 45, 60];
    const curMin = Math.round(targetDurationMs / 60000);
    const nextMin = presets[(presets.indexOf(curMin) + 1) % presets.length];
    targetDurationMs = nextMin * 60 * 1000;
    remainingMs = targetDurationMs;
    persistTimer();
    renderClock();
    showToast(`Sayaç: ${nextMin} dakika`, 1100);
  });

  dock.querySelectorAll('.os-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      stopTimer();
      mode = tab.dataset.osMode;
      syncModeUI();
      persistTimer();
      renderClock();
    });
  });

  collapseBtn.addEventListener('click', () => {
    const collapsed = dock.classList.toggle('is-collapsed');
    collapseBtn.textContent = collapsed ? '▸' : '▾';
    saveState({ collapsed });
  });

  /* Paneli tamamen gizle / üst çubuktaki düğmeyle tekrar göster (sayaç arka planda çalışmaya devam eder) */
  const setDockHidden = (h) => {
    dock.hidden = !!h;
    saveState({ hidden: !!h });
    const hb = document.getElementById('osDockBtn');
    if (hb) hb.classList.toggle('on', !h);
  };
  document.getElementById('os-close-btn').addEventListener('click', () => setDockHidden(true));
  (function mountDockToggle() {
    const ref = document.getElementById('mp3Btn');
    if (!ref || document.getElementById('osDockBtn')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'osDockBtn'; b.className = ref.className.replace(/\bon\b/, '').trim();
    b.title = 'Odak sayaç panelini göster / gizle'; b.setAttribute('aria-label', 'Odak sayaç panelini göster veya gizle');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="6" rx="2"/><path d="M3 15h8M3 19h5"/></svg>';
    ref.parentNode.insertBefore(b, ref);
    b.classList.toggle('on', !dock.hidden);
    b.addEventListener('click', (e) => { e.stopPropagation(); setDockHidden(!dock.hidden); });
  })();

  /* Sürüklenebilir Stüdyo Çubuğu */
  (() => {
    const applyPos = (pos) => {
      if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return;
      dock.style.left = Math.max(8, Math.min(pos.x, window.innerWidth - 120)) + 'px';
      dock.style.top = Math.max(8, Math.min(pos.y, window.innerHeight - 48)) + 'px';
      dock.style.right = 'auto';
      dock.style.bottom = 'auto';
    };
    if (saved.dockPos) {
      requestAnimationFrame(() => applyPos(saved.dockPos));
    }

    let dragging = false, ox = 0, oy = 0, lastPos = null;
    gripBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      const r = dock.getBoundingClientRect();
      ox = e.clientX - r.left;
      oy = e.clientY - r.top;
      gripBtn.setPointerCapture?.(e.pointerId);
    });
    gripBtn.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const r = dock.getBoundingClientRect();
      const x = Math.max(8, Math.min(e.clientX - ox, window.innerWidth - r.width - 8));
      const y = Math.max(8, Math.min(e.clientY - oy, window.innerHeight - r.height - 8));
      lastPos = { x, y };
      applyPos(lastPos);
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { gripBtn.releasePointerCapture?.(e.pointerId); } catch {}
      if (lastPos) saveState({ dockPos: lastPos });
    };
    gripBtn.addEventListener('pointerup', endDrag);
    gripBtn.addEventListener('pointercancel', endDrag);
    gripBtn.addEventListener('dblclick', () => {
      dock.style.left = '';
      dock.style.top = '';
      dock.style.right = '';
      dock.style.bottom = '';
      lastPos = null;
      saveState({ dockPos: null });
      showToast('Panel konumu sıfırlandı', 1200);
    });
  })();

  /* Ses Seçimi & Yerel MP3 */
  let lastActiveSound = 'off';
  soundSelect.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val === 'off') {
      currentSoundType = 'off';
      lastActiveSound = 'off';
      stopFocusSound();
      showToast('Odak sesi kapatıldı', 1200);
    } else if (val === 'local') {
      fileInput.click();
    } else {
      lastActiveSound = val;
      startSynthSound(val);
      const label = soundSelect.options[soundSelect.selectedIndex]?.text || 'Odak sesi';
      showToast(`${label} başlatıldı`, 1600);
    }
  });

  volRange.addEventListener('input', (e) => {
    applyVolume(e.target.value);
  });

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    fileInput.value = '';
    if (!file) {
      soundSelect.value = lastActiveSound;
      return;
    }
    stopFocusSound();
    if (localObjectUrl) {
      try { URL.revokeObjectURL(localObjectUrl); } catch {}
    }
    localObjectUrl = URL.createObjectURL(file);
    currentSoundType = 'local';
    lastActiveSound = 'local';
    localAudioEl.src = localObjectUrl;
    localAudioEl.volume = currentVolume;
    localAudioEl.play()
      .then(() => showToast(`Çalınıyor: ${file.name}`, 2200))
      .catch(() => showToast('Ses çalınamadı — ekrana dokunup tekrar dene', 2600));
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isRunning) tick();
    else if (document.hidden) persistTimer();
  });

  window.addEventListener('pagehide', () => {
    persistTimer();
    stopFocusSound();
    if (localObjectUrl) {
      try { URL.revokeObjectURL(localObjectUrl); } catch {}
      localObjectUrl = null;
    }
  });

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