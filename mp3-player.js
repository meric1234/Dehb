/* Odak Not — mp3-player.js
   Müzik düğmesi (#mp3Btn) + açılır pencere (#mp3Pop): yerel MP3, hazır ortam sesleri,
   Web Audio ile üretilen sesler (yağmur, brown noise, 40Hz binaural, 6Hz theta). */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const btn = $('mp3Btn'), pop = $('mp3Pop');
  if (!btn || !pop) return;

  const FILES = {
    fire: 'audio/fire-crackling-with-wind-gusts-gregor-quendel-1-01-03 (1).mp3',
    piano: 'audio/pianocafe_kumi-emotional-pianosecret-love-252596 (compressed by happyscribe.com).mp3',
    symphony: 'audio/miromaxmusic-classical-symphony-no-copyright-637830 (compressed by happyscribe.com).mp3',
    lofi: 'audio/danyvin-lofi-chill-638526 (compressed by happyscribe.com).mp3',
    forest: 'audio/forest-ambience-light-birdsong-distant-rooster-vincentmets-1-03-38 (compressed by happyscribe.com).mp3',
    city: 'audio/mixkit-urban-city-ambience-at-night-2678 (compressed by happyscribe.com) (1).wav'
  };
  const NAMES = { fire: 'Şömine', rain: 'Yağmur', piano: 'Piyano', symphony: 'Senfoni', lofi: 'Lo-Fi', forest: 'Orman', city: 'Şehir', gamma40: '40Hz Binaural', theta: '6Hz Theta', brown: 'Brown Noise' };

  const audio = new Audio();
  audio.preload = 'auto';
  audio.loop = true;
  let loop = true;
  const LSK = 'on-music-v1';
  const pref = (() => { try { return JSON.parse(localStorage.getItem(LSK) || '{}') || {}; } catch { return {}; } })();
  const savePref = () => { try { localStorage.setItem(LSK, JSON.stringify(pref)); } catch {} };
  let vol = typeof pref.vol === 'number' ? Math.min(1, Math.max(0, pref.vol)) : (parseFloat($('mp3Vol').value) || 0.6);
  $('mp3Vol').value = vol;
  audio.volume = vol;

  let queue = [];          // kullanıcı MP3 listesi [{name,url}]
  let qi = 0;
  let mode = 'none';       // none | file | synth
  let synth = null;        // {ctx, gain, stop()}
  let activePreset = null;

  const fmt = s => { s = Math.max(0, s | 0); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const setTrack = t => { $('mp3Track').textContent = t || 'Seçim yapılmadı'; const n = $('mp3Name'); if (n) { n.textContent = t ? t.slice(0, 14) : ''; n.hidden = !t; } };

  function refreshUI() {
    const playing = mode === 'synth' ? !!synth : (mode === 'file' && !audio.paused);
    btn.classList.toggle('playing', playing);
    $('mp3Play').disabled = mode === 'none';
    $('mp3Play').textContent = playing ? 'Duraklat' : 'Oynat';
    const seekable = mode === 'file';
    ['mp3Seek', 'mp3Rew', 'mp3Fwd'].forEach(id => { $(id).disabled = !seekable; });
    $('mp3Next').hidden = queue.length < 2 || activePreset !== null;
    pop.querySelectorAll('[data-snd]').forEach(b => b.classList.toggle('active-snd', b.dataset.snd === activePreset));
    const lb = $('mp3Last');
    if (lb) { const show = mode === 'none' && pref.last && NAMES[pref.last]; lb.hidden = !show; if (show) lb.textContent = '▶ Son çalan: ' + NAMES[pref.last]; }
    window.dispatchEvent(new CustomEvent('on-music-change'));
  }

  /* ---------- Web Audio sesleri ---------- */
  function stopSynth() {
    if (!synth) return;
    try { synth.stop(); } catch {}
    try { synth.ctx.close(); } catch {}
    synth = null;
  }
  function noiseBuffer(ctx, type) {
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    if (type === 'brown') { let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } }
    else for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function startSynth(kind) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Tarayıcı Web Audio desteklemiyor');
    const ctx = new AC();
    const gain = ctx.createGain(); gain.gain.value = vol; gain.connect(ctx.destination);
    const nodes = [];
    if (kind === 'brown' || kind === 'rain') {
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, kind); src.loop = true;
      if (kind === 'rain') {
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
        src.connect(hp); hp.connect(lp); lp.connect(gain);
        gain.gain.value = vol * 0.6;
      } else src.connect(gain);
      src.start(); nodes.push(src);
    } else {
      const [fl, fr] = kind === 'gamma40' ? [200, 240] : [200, 206];
      const merger = ctx.createChannelMerger(2);
      [fl, fr].forEach((f, i) => {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const g = ctx.createGain(); g.gain.value = 0.35;
        o.connect(g); g.connect(merger, 0, i); o.start(); nodes.push(o);
      });
      merger.connect(gain);
    }
    synth = { ctx, gain, kind, stop() { nodes.forEach(n => { try { n.stop(); } catch {} }); } };
    return ctx.resume ? ctx.resume() : Promise.resolve();
  }

  function stopAll() {
    stopSynth();
    audio.pause();
  }

  async function playPreset(key) {
    if (activePreset === key && (synth || !audio.paused)) { stopAll(); mode = 'none'; activePreset = null; setTrack(''); refreshUI(); return; }
    stopAll();
    activePreset = key;
    setTrack(NAMES[key] || key);
    try {
      if (FILES[key]) {
        mode = 'file';
        audio.loop = true;
        audio.src = encodeURI(FILES[key]);
        await audio.play();
      } else {
        mode = 'synth';
        await startSynth(key);
      }
      pref.last = key; savePref();
    } catch (err) {
      mode = 'none'; activePreset = null; setTrack('');
      window.ON?.app?.toast?.('Ses çalınamadı: ' + (err.message || err));
    }
    refreshUI();
  }

  async function playQueue(i) {
    if (!queue.length) return;
    stopAll(); qi = (i + queue.length) % queue.length;
    activePreset = null; mode = 'file';
    audio.loop = queue.length === 1 && loop;
    audio.src = queue[qi].url;
    setTrack(queue[qi].name);
    try { await audio.play(); } catch (err) { window.ON?.app?.toast?.('MP3 çalınamadı: ' + (err.message || err)); }
    refreshUI();
  }

  function setVol(v) {
    vol = Math.min(1, Math.max(0, v));
    audio.volume = vol;
    if (synth) synth.gain.gain.value = synth.kind === 'rain' ? vol * 0.6 : vol;
    const r = $('mp3Vol'); if (r && Number(r.value) !== vol) r.value = vol;
    pref.vol = vol; savePref();
  }
  function stopPlayback() {
    stopAll(); mode = 'none'; activePreset = null; setTrack(''); refreshUI();
  }

  /* ---------- Olaylar ---------- */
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
    queue.forEach(q => URL.revokeObjectURL(q.url));
    queue = files.map(f => ({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) }));
    e.target.value = '';
    playQueue(0);
  });

  $('mp3Play').addEventListener('click', async () => {
    if (mode === 'synth') { stopSynth(); mode = 'none'; activePreset = null; setTrack(''); refreshUI(); return; }
    if (mode === 'file') { if (audio.paused) { try { await audio.play(); } catch {} } else audio.pause(); refreshUI(); }
  });
  $('mp3Next').addEventListener('click', () => playQueue(qi + 1));
  $('mp3Rew').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 10); });
  $('mp3Fwd').addEventListener('click', () => { audio.currentTime = Math.min(audio.duration || 1e9, audio.currentTime + 10); });

  const seek = $('mp3Seek');
  let seeking = false;
  seek.addEventListener('input', () => { seeking = true; if (audio.duration) audio.currentTime = (seek.value / 100) * audio.duration; });
  seek.addEventListener('change', () => { seeking = false; });
  audio.addEventListener('timeupdate', () => {
    $('mp3CurTime').textContent = fmt(audio.currentTime);
    $('mp3DurTime').textContent = fmt(audio.duration || 0);
    if (!seeking && audio.duration) seek.value = (audio.currentTime / audio.duration) * 100;
  });
  audio.addEventListener('play', refreshUI);
  audio.addEventListener('pause', refreshUI);
  audio.addEventListener('ended', () => { if (queue.length > 1 && activePreset === null) playQueue(qi + 1); else refreshUI(); });
  audio.addEventListener('error', () => {
    if (mode === 'file') { window.ON?.app?.toast?.('Ses dosyası bulunamadı veya açılamadı'); mode = 'none'; activePreset = null; setTrack(''); refreshUI(); }
  });

  $('mp3Vol').addEventListener('input', e => {
    setVol(parseFloat(e.target.value) || 0);
  });
  $('mp3Loop').addEventListener('click', () => {
    loop = !loop;
    $('mp3Loop').textContent = 'Döngü: ' + (loop ? 'Açık' : 'Kapalı');
    audio.loop = activePreset ? true : (queue.length === 1 && loop);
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
  window.addEventListener('on-timer-start', () => { if (pref.autoStart && pref.last && mode === 'none') playPreset(pref.last); });
  window.addEventListener('on-timer-done', () => { if (pref.autoStop !== false && mode !== 'none') stopPlayback(); });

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
