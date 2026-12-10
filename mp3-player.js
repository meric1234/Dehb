/* Odak Not — mp3-player.js
   Müzik düğmesi (#mp3Btn) + açılır pencere (#mp3Pop): yerel MP3, hazır ortam sesleri ve
   Web Audio ile üretilen sesler (brown/pembe gürültü, yağmur, okyanus, ambient, binaural).

   Ses kalitesi için:
   - Tüm sesler tek bir AudioContext'ten, ses seviyesi + yumuşak sınırlayıcı (limiter) üzerinden çıkar;
     böylece hiçbir ses kırpılıp cızırdamaz.
   - Sesler yavaşça açılır/kapanır, ses değiştirirken eski ve yeni ses çapraz geçişle (crossfade) karışır.
   - Üretilen gürültüler uzun, stereo ve başa dönüşü görünmez (dikişsiz) tamponlardan çalınır: "tık" yok.
   - Dosyalar iki oynatıcı arasında çapraz geçişle döngüye girer: döngü noktasında boşluk/tık yok. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const btn = $('mp3Btn'), pop = $('mp3Pop');
  if (!btn || !pop) return;

  const FILES = {
    fire: 'audio/fire.mp3',
    piano: 'audio/piano.mp3',
    symphony: 'audio/symphony.mp3',
    lofi: 'audio/lofi.mp3',
    forest: 'audio/forest.mp3',
    city: 'audio/city.mp3'
  };
  // Parçaların sonundaki kendi sönme kısmı (sn): döngü bu kısımdan önce başa sarar, ses düşmez.
  const TAIL = { lofi: 5, symphony: 5, piano: 3, forest: 2, fire: 0.5, city: 1 };
  const NAMES = {
    brown: 'Brown Noise', pink: 'Pembe Gürültü', gamma40: '40Hz Binaural', theta: '6Hz Theta',
    ambient: 'Sakin Ambient', rain: 'Yağmur', ocean: 'Okyanus', fire: 'Şömine', piano: 'Piyano',
    symphony: 'Senfoni', lofi: 'Lo-Fi', forest: 'Orman', city: 'Şehir'
  };

  const FADE_IN = 2.2;    // sn: ses yavaşça açılır
  const FADE_OUT = 1.6;   // sn: ses yavaşça kapanır / çapraz geçiş
  const LOOP_XF = 4;      // sn: dosya döngüsünde çapraz geçiş süresi

  const LSK = 'on-music-v1';
  const pref = (() => { try { return JSON.parse(localStorage.getItem(LSK) || '{}') || {}; } catch { return {}; } })();
  const savePref = () => { try { localStorage.setItem(LSK, JSON.stringify(pref)); } catch {} };
  let vol = typeof pref.vol === 'number' ? Math.min(1, Math.max(0, pref.vol)) : (parseFloat($('mp3Vol').value) || 0.6);
  $('mp3Vol').value = vol;
  const volGain = v => v * v; // kulağa doğal gelen ses eğrisi

  let loop = true;
  let queue = [];          // kullanıcı MP3 listesi [{name,url}]
  let qi = 0;
  let voice = null;        // şu an çalan ses
  let activePreset = null;

  const fmt = s => { s = Math.max(0, s | 0); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const setTrack = t => { $('mp3Track').textContent = t || 'Seçim yapılmadı'; const n = $('mp3Name'); if (n) { n.textContent = t ? t.slice(0, 14) : ''; n.hidden = !t; } };
  const toast = msg => window.ON?.app?.toast?.(msg);

  /* =========================================================
     Ses motoru: tek AudioContext → ana ses → limiter → hoparlör
     ========================================================= */
  let ctx = null, master = null, idleTimer = 0;
  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Tarayıcı Web Audio desteklemiyor');
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volGain(vol);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.3;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    return ctx;
  }
  async function wake() {
    ensureCtx();
    clearTimeout(idleTimer);
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch {} }
  }
  function sleepSoon() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!voice && ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }, (FADE_OUT + 1) * 1000);
  }

  function ramp(param, to, sec) {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(to, t + Math.max(0.02, sec));
  }
  const filt = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; return n; };
  const gainNode = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const chain = (...ns) => { for (let i = 0; i < ns.length - 1; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; };
  function lfo(rate, depth, target) {
    const o = ctx.createOscillator(); o.frequency.value = rate;
    const g = gainNode(depth); o.connect(g); g.connect(target); o.start();
    return o;
  }

  /* ---------- Dikişsiz, stereo gürültü tamponları ---------- */
  const bufCache = {};
  // Tamponun sonu başına eşit güçlü çapraz geçişle eklenir: döngü noktasında süreksizlik (tık) olmaz.
  function seamless(seconds, gen, targetRms) {
    const sr = ctx.sampleRate, N = Math.floor(seconds * sr), F = Math.floor(1.5 * sr);
    const buf = ctx.createBuffer(2, N, sr);
    for (let c = 0; c < 2; c++) {
      const x = new Float32Array(N + F); gen(x, sr);
      const y = buf.getChannelData(c);
      for (let i = F; i < N; i++) y[i] = x[i];
      for (let i = 0; i < F; i++) { const t = (i / F) * Math.PI / 2; y[i] = x[i] * Math.sin(t) + x[N + i] * Math.cos(t); }
      let s = 0; for (let i = 0; i < N; i++) s += y[i] * y[i];
      const k = targetRms / (Math.sqrt(s / N) || 1);
      for (let i = 0; i < N; i++) y[i] *= k;
    }
    return buf;
  }
  const WARM = 8000;
  function genWhite(x) { for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
  function genPink(x) { // Paul Kellett filtresi
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = -WARM; i < x.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
      const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
      if (i >= 0) x[i] = v;
    }
  }
  function genBrown(x) {
    let last = 0, dc = 0;
    for (let i = -WARM; i < x.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      dc += (last - dc) * 0.0005; // çok yavaş kaymayı (DC) temizle
      if (i >= 0) x[i] = last - dc;
    }
  }
  function genDrops(x, sr) { // yağmur damlaları: kısa, sönümlenen tıpırtılar
    const count = Math.floor((x.length / sr) * 38);
    for (let k = 0; k < count; k++) {
      const at = Math.floor(Math.random() * x.length), amp = 0.15 + 0.85 * Math.pow(Math.random(), 2.5);
      const d = sr * (0.002 + 0.006 * Math.random());
      for (let j = 0; j < d * 5 && at + j < x.length; j++) x[at + j] += amp * (Math.random() * 2 - 1) * Math.exp(-j / d);
    }
  }
  function getBuf(type) {
    if (bufCache[type]) return bufCache[type];
    const gens = { white: genWhite, pink: genPink, brown: genBrown, drops: genDrops };
    return (bufCache[type] = seamless(type === 'drops' ? 9 : 12, gens[type], 0.12));
  }
  function noise(type, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = getBuf(type); s.loop = true; s.playbackRate.value = rate;
    s.start(0, Math.random() * s.buffer.duration);
    return s;
  }
  let irBuf = null;
  function reverb() { // ambient için yumuşak, geniş yankı
    if (!irBuf) {
      const sr = ctx.sampleRate, len = Math.floor(sr * 3.2);
      irBuf = ctx.createBuffer(2, len, sr);
      for (let c = 0; c < 2; c++) { const d = irBuf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * 0.5; }
    }
    const cv = ctx.createConvolver(); cv.buffer = irBuf; return cv;
  }

  /* ---------- Üretilen sesler ---------- */
  const SYNTHS = {
    brown(out) {
      const s = noise('brown');
      chain(s, filt('highpass', 30), filt('lowpass', 650, 0.5), gainNode(0.8), out);
      return [s];
    },
    pink(out) {
      const s = noise('pink');
      chain(s, filt('highpass', 40), filt('lowpass', 4200, 0.5), gainNode(0.7), out);
      return [s];
    },
    rain(out) {
      const bed = noise('pink'), drops = noise('drops'), rumble = noise('brown', 0.9);
      const bedG = gainNode(0.55);
      chain(bed, filt('highpass', 280), filt('lowpass', 3600, 0.4), bedG, out);
      chain(drops, filt('bandpass', 2400, 0.7), filt('lowpass', 6000), gainNode(0.28), out);
      chain(rumble, filt('lowpass', 220), gainNode(0.5), out);
      const l = lfo(0.11, 0.1, bedG.gain); // yağmur yoğunluğunda hafif dalgalanma
      return [bed, drops, rumble, l];
    },
    ocean(out) {
      const body = noise('brown'), foam = noise('pink', 0.97);
      const lp = filt('lowpass', 520, 0.6), bodyG = gainNode(0.55);
      chain(body, filt('highpass', 35), lp, bodyG, out);
      const foamG = gainNode(0.09);
      chain(foam, filt('highpass', 900), filt('lowpass', 5200, 0.4), foamG, out);
      // ~12 sn'lik dalgalar: iki yavaş LFO düzensiz, doğal bir ritim verir
      const l1 = lfo(0.083, 340, lp.frequency), l2 = lfo(0.037, 160, lp.frequency);
      const l3 = lfo(0.083, 0.33, bodyG.gain), l4 = lfo(0.083, 0.075, foamG.gain), l5 = lfo(0.037, 0.11, bodyG.gain);
      return [body, foam, l1, l2, l3, l4, l5];
    },
    ambient(out) {
      // Yavaşça değişen yumuşak akorlar (Am9 → Fmaj7 → C → G6) + geniş yankı
      const CH = [[110, 164.81, 246.94, 261.63, 329.63], [87.31, 130.81, 220, 261.63, 329.63], [130.81, 196, 246.94, 329.63, 392], [98, 146.83, 246.94, 293.66, 329.63]];
      const tone = filt('lowpass', 1300, 0.3), dry = gainNode(0.29), wet = gainNode(0.4), rv = reverb();
      tone.connect(dry); dry.connect(out); tone.connect(rv); rv.connect(wet); wet.connect(out);
      const nodes = [], oscs = [];
      CH[0].forEach((f, i) => {
        const vg = gainNode(0.07);
        vg.connect(tone);
        [[-5, 'sine', 1], [5, 'triangle', 0.45]].forEach(([cents, type, lvl]) => {
          const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents;
          const g = gainNode(lvl); o.connect(g); g.connect(vg); o.start(); nodes.push(o); oscs.push([o, i]);
        });
        nodes.push(lfo(0.04 + i * 0.013, 0.035, vg.gain)); // her ses kendi temposunda nefes alır
      });
      let ci = 0;
      const timer = setInterval(() => {
        ci = (ci + 1) % CH.length;
        const t = ctx.currentTime;
        oscs.forEach(([o, i]) => o.frequency.setTargetAtTime(CH[ci][i], t, 1.6));
      }, 15000);
      nodes.cleanup = () => clearInterval(timer);
      return nodes;
    },
    gamma40(out) { return binaural(out, 200, 240); },
    theta(out) { return binaural(out, 200, 206); }
  };
  function binaural(out, fl, fr) {
    const merger = ctx.createChannelMerger(2), nodes = [];
    [fl, fr].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = gainNode(0.11); o.connect(g); g.connect(merger, 0, i); o.start(); nodes.push(o);
    });
    merger.connect(out);
    // Saf tonun yorucu etkisini yumuşatan hafif pembe gürültü yatağı
    const bed = noise('pink'); chain(bed, filt('lowpass', 1500, 0.4), gainNode(0.15), out); nodes.push(bed);
    return nodes;
  }

  function makeSynthVoice(kind) {
    const out = gainNode(0); out.connect(master);
    const nodes = SYNTHS[kind](out);
    return {
      kind: 'synth', out, paused: false,
      dispose() { nodes.forEach(n => { try { n.stop(); } catch {} }); nodes.cleanup?.(); try { out.disconnect(); } catch {} }
    };
  }

  /* ---------- Dosya sesi: iki oynatıcı arasında çapraz geçişli döngü ---------- */
  function makeFileVoice(first, getNext, onSwap) {
    const out = gainNode(0); out.connect(master);
    const els = [0, 1].map(() => {
      const a = new Audio(); a.preload = 'auto';
      const g = gainNode(0);
      ctx.createMediaElementSource(a).connect(g); g.connect(out);
      return { a, g, item: null };
    });
    let cur = 0, xfading = false, pending = null, disposed = false;
    const v = {
      kind: 'file', out, paused: false,
      el: () => els[cur].a,
      async start() {
        const e = els[cur]; e.item = first; e.a.src = first.url; e.g.gain.value = 1;
        await e.a.play();
      },
      pause() {
        v.paused = true; ramp(out.gain, 0, 0.35);
        setTimeout(() => { if (v.paused) els.forEach(e => e.a.pause()); }, 380);
      },
      async resume() {
        v.paused = false;
        const plays = [els[cur].a.play()];
        if (xfading) plays.push(els[1 - cur].a.play());
        await Promise.all(plays);
        ramp(out.gain, 1, 0.6);
      },
      dispose() {
        disposed = true; clearInterval(tick);
        els.forEach(e => { e.a.pause(); e.a.removeAttribute('src'); try { e.a.load(); } catch {} });
        try { out.disconnect(); } catch {}
      }
    };
    const tick = setInterval(() => {
      if (disposed || v.paused || xfading) return;
      const e = els[cur], a = e.a, d = a.duration;
      if (!d || !isFinite(d) || d < LOOP_XF * 3 || a.paused) return;
      const left = d - (e.item?.tail || 0) - a.currentTime;
      if (left <= LOOP_XF + 8 && !pending) {          // sıradakini önceden yükle
        pending = getNext();
        if (pending) { const o = els[1 - cur]; o.item = pending; if (o.a.src !== new URL(pending.url, location.href).href) o.a.src = pending.url; o.a.preload = 'auto'; o.a.load(); }
      }
      if (left <= LOOP_XF && pending) {               // çapraz geçiş
        xfading = true;
        const o = els[1 - cur];
        o.a.currentTime = 0; o.g.gain.value = 0;
        o.a.play().catch(() => {});
        ramp(o.g.gain, 1, LOOP_XF); ramp(e.g.gain, 0, LOOP_XF);
        cur = 1 - cur; pending = null;
        onSwap(o.item);
        setTimeout(() => { if (!disposed) { e.a.pause(); xfading = false; } }, LOOP_XF * 1000 + 100);
      }
    }, 200);
    els.forEach((e, i) => {
      e.a.addEventListener('ended', () => { if (i === cur && !xfading && voice === v) stopPlayback(); });
      e.a.addEventListener('error', () => {
        if (voice !== v || i !== cur) return;
        toast('Ses dosyası bulunamadı veya açılamadı'); stopPlayback();
      });
    });
    return v;
  }

  /* ---------- Sesler arası yumuşak geçiş ---------- */
  function retire(v, sec = FADE_OUT) {
    if (!v) return;
    try { ramp(v.out.gain, 0, sec); } catch {}
    setTimeout(() => { try { v.dispose(); } catch {} }, sec * 1000 + 150);
  }
  async function switchTo(make) {
    await wake();
    const old = voice;
    const v = make();
    voice = v;
    retire(old);
    if (v.start) await v.start();
    ramp(v.out.gain, 1, old ? FADE_OUT : FADE_IN);
    return v;
  }

  function stopPlayback() {
    if (voice) retire(voice, voice.paused ? 0.05 : FADE_OUT);
    voice = null; activePreset = null; setTrack(''); sleepSoon(); refreshUI();
  }

  async function playPreset(key) {
    if (activePreset === key && voice && !voice.paused) { stopPlayback(); return; }
    if (!FILES[key] && !SYNTHS[key]) return;
    activePreset = key;
    setTrack(NAMES[key] || key);
    try {
      if (FILES[key]) {
        const item = { name: NAMES[key], url: FILES[key], tail: TAIL[key] || 0 };
        await switchTo(() => makeFileVoice(item, () => item, () => {}));
      } else {
        await switchTo(() => makeSynthVoice(key));
      }
      pref.last = key; savePref();
    } catch (err) {
      if (activePreset === key) { if (voice) retire(voice, 0.05); voice = null; activePreset = null; setTrack(''); }
      toast('Ses çalınamadı: ' + (err.message || err));
    }
    refreshUI();
  }

  async function playQueue(i) {
    if (!queue.length) return;
    qi = (i + queue.length) % queue.length;
    activePreset = null;
    setTrack(queue[qi].name);
    let nextIdx = qi;
    const getNext = () => {
      if (queue.length === 1) return loop ? queue[0] : null;
      nextIdx = (qi + 1) % queue.length;
      return queue[nextIdx];
    };
    const onSwap = item => { qi = queue.indexOf(item); if (qi < 0) qi = 0; setTrack(item.name); refreshUI(); };
    try { await switchTo(() => makeFileVoice(queue[qi], getNext, onSwap)); }
    catch (err) { toast('MP3 çalınamadı: ' + (err.message || err)); stopPlayback(); }
    refreshUI();
  }

  function setVol(v) {
    vol = Math.min(1, Math.max(0, v));
    if (ctx && master) ramp(master.gain, volGain(vol), 0.08);
    const r = $('mp3Vol'); if (r && Number(r.value) !== vol) r.value = vol;
    pref.vol = vol; savePref();
  }

  /* ---------- Arayüz ---------- */
  function refreshUI() {
    const playing = !!voice && !voice.paused;
    btn.classList.toggle('playing', playing);
    $('mp3Play').disabled = !voice;
    $('mp3Play').textContent = playing ? (voice.kind === 'synth' ? 'Durdur' : 'Duraklat') : 'Oynat';
    const seekable = voice?.kind === 'file';
    ['mp3Seek', 'mp3Rew', 'mp3Fwd'].forEach(id => { $(id).disabled = !seekable; });
    $('mp3Next').hidden = queue.length < 2 || activePreset !== null;
    pop.querySelectorAll('[data-snd]').forEach(b => b.classList.toggle('active-snd', b.dataset.snd === activePreset));
    const lb = $('mp3Last');
    if (lb) { const show = !voice && pref.last && NAMES[pref.last]; lb.hidden = !show; if (show) lb.textContent = '▶ Son çalan: ' + NAMES[pref.last]; }
    window.dispatchEvent(new CustomEvent('on-music-change'));
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    const opening = pop.hidden;
    if (window.ON?.app?.closePanelsExcept) window.ON.app.closePanelsExcept('mp3');
    pop.hidden = !opening;
    if (!pop.hidden) {
      const r = btn.getBoundingClientRect();
      pop.style.top = r.bottom + 8 + 'px';
      pop.style.left = Math.max(8, Math.min(r.left - 110, innerWidth - 292)) + 'px';
      pop.style.right = 'auto';
      refreshUI();
    }
  });
  pop.addEventListener('pointerdown', e => e.stopPropagation());
  pop.addEventListener('click', e => e.stopPropagation());

  pop.querySelectorAll('[data-snd]').forEach(b => b.addEventListener('click', () => playPreset(b.dataset.snd)));

  $('mp3Pick').addEventListener('click', () => $('mp3In').click());
  $('mp3In').addEventListener('change', e => {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    const old = queue;
    queue = files.map(f => ({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) }));
    setTimeout(() => old.forEach(q => URL.revokeObjectURL(q.url)), (FADE_OUT + 1) * 1000);
    e.target.value = '';
    playQueue(0);
  });

  $('mp3Play').addEventListener('click', async () => {
    if (!voice) return;
    if (voice.kind === 'synth') { stopPlayback(); return; }
    try { if (voice.paused) { await wake(); await voice.resume(); } else voice.pause(); } catch {}
    refreshUI();
  });
  $('mp3Next').addEventListener('click', () => playQueue(qi + 1));
  $('mp3Rew').addEventListener('click', () => { const a = voice?.el?.(); if (a) a.currentTime = Math.max(0, a.currentTime - 10); });
  $('mp3Fwd').addEventListener('click', () => { const a = voice?.el?.(); if (a) a.currentTime = Math.min((a.duration || 1e9) - 0.5, a.currentTime + 10); });

  const seek = $('mp3Seek');
  let seeking = false;
  seek.addEventListener('input', () => { seeking = true; const a = voice?.el?.(); if (a?.duration) a.currentTime = (seek.value / 100) * a.duration; });
  seek.addEventListener('change', () => { seeking = false; });
  setInterval(() => {
    if (pop.hidden) return;
    const a = voice?.el?.();
    $('mp3CurTime').textContent = fmt(a ? a.currentTime : 0);
    $('mp3DurTime').textContent = fmt(a && isFinite(a.duration) ? a.duration : 0);
    if (!seeking) seek.value = a && a.duration ? (a.currentTime / a.duration) * 100 : 0;
  }, 500);

  $('mp3Vol').addEventListener('input', e => setVol(parseFloat(e.target.value) || 0));
  $('mp3Loop').addEventListener('click', () => {
    loop = !loop;
    $('mp3Loop').textContent = 'Döngü: ' + (loop ? 'Açık' : 'Kapalı');
  });

  document.addEventListener('pointerdown', e => {
    if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) pop.hidden = true;
  });

  /* ---------- Ayarlar ve sayaç bağlantısı ---------- */
  $('mp3AutoStart').checked = !!pref.autoStart;
  $('mp3AutoStop').checked = pref.autoStop !== false;
  $('mp3AutoStart').addEventListener('change', e => { pref.autoStart = e.target.checked; savePref(); });
  $('mp3AutoStop').addEventListener('change', e => { pref.autoStop = e.target.checked; savePref(); });
  $('mp3Last').addEventListener('click', () => { if (pref.last) playPreset(pref.last); });
  window.addEventListener('on-timer-start', () => { if (pref.autoStart && pref.last && !voice) playPreset(pref.last); });
  window.addEventListener('on-timer-done', () => { if (pref.autoStop !== false && voice) stopPlayback(); });

  /* ---------- Diğer dosyalar için küçük API ---------- */
  const ON = window.ON || (window.ON = {});
  ON.music = {
    names: NAMES,
    toggle: key => playPreset(key),
    start: key => { if (activePreset !== key) return playPreset(key); },
    stop: stopPlayback,
    current: () => activePreset,
    last: () => pref.last || null,
    vol: () => vol,
    setVol,
    open: () => { if (pop.hidden) btn.click(); }
  };
  refreshUI();
})();
