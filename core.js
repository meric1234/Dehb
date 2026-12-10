/* core.js — Odak Not çekirdek altyapısı: olay veriyolu (ON.bus), modül kaydı, zil sesi ve Gemini yedekli ağ istemcisi. */
(() => {
  'use strict';
  const ON = window.ON || (window.ON = {});

  /* ---------------- 1. Olay Veriyolu (ON.bus) ---------------- */
  const listeners = new Map();

  function on(event, fn) {
    if (!event || typeof fn !== 'function') return () => {};
    let set = listeners.get(event);
    if (!set) { set = new Set(); listeners.set(event, set); }
    set.add(fn);
    return () => off(event, fn);
  }

  function off(event, fn) {
    const set = listeners.get(event);
    if (set) set.delete(fn);
  }

  function emit(event, detail) {
    const set = listeners.get(event);
    if (set) {
      for (const fn of [...set]) {
        try { fn(detail); } catch (err) { console.error(`[ON.bus:${event}]`, err); }
      }
    }
    try {
      if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent(event, { detail }));
      }
    } catch {}
  }

  ON.bus = { on, off, emit };

  /* ---------------- 2. Modül Kayıt Sistemi ---------------- */
  const registry = new Map();
  let initialized = false;
  let bootCtx = null;

  function registerModule(mod) {
    if (!mod || !mod.id) throw new Error('Modül kaydı için benzersiz "id" gerekli.');
    registry.set(mod.id, mod);
    if (initialized && typeof mod.init === 'function') {
      try { mod.init(bootCtx); } catch (err) { console.error(`[ON.module:${mod.id}]`, err); }
    }
    return mod;
  }

  function initModules(ctx) {
    bootCtx = ctx || {};
    initialized = true;
    for (const [id, mod] of registry) {
      if (typeof mod.init === 'function') {
        try { mod.init(bootCtx); } catch (err) { console.error(`[ON.module:${id}]`, err); }
      }
    }
  }

  function notifyNotebookChange(nb) {
    emit('on-notebook-change', nb);
    for (const [id, mod] of registry) {
      if (typeof mod.onNotebookChange === 'function') {
        try { mod.onNotebookChange(nb); } catch (err) { console.error(`[ON.module:${id}]`, err); }
      }
    }
  }

  ON.modules = registry;
  ON.registerModule = registerModule;
  ON.initModules = initModules;
  ON.notifyNotebookChange = notifyNotebookChange;

  /* ---------------- 3. Tamamlanma Zili (ON.chime) ---------------- */
  let audioCtx = null;
  ON.chime = function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        const t0 = audioCtx.currentTime + idx * 0.14;
        g.gain.setValueAtTime(0.001, t0);
        g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(t0);
        o.stop(t0 + 0.95);
      });
    } catch {}
  };

  /* ---------------- 4. Gemini API Yedekli İstek (429/503) ---------------- */
  const SAFE_FALLBACK_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest'
  ];

  ON.geminiFetch = async function geminiFetch(url, init, onStatus) {
    let response = await fetch(url, init);
    if (response.status !== 429 && response.status !== 503) return response;

    const urlStr = typeof url === 'string' ? url : (url?.url || '');
    for (const model of SAFE_FALLBACK_MODELS) {
      const nextUrl = urlStr.replace(/\/models\/[^:?]+:generateContent/, `/models/${model}:generateContent`);
      if (nextUrl === urlStr) continue;
      if (typeof onStatus === 'function') onStatus(`Model yoğun, yedek modele geçiliyor: ${model}`);
      response = await fetch(nextUrl, init);
      if (response.ok || (response.status !== 429 && response.status !== 503)) return response;
    }
    return response;
  };
})();
