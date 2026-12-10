/* odi.js — Odi: DEHB'li öğrenciler için çalışma arkadaşı robot
   Görünüm: sağ altta nefes alan, göz kırpan, gözleriyle seni takip eden küçük robot. Ruh hali:
     idle · happy · focus (odakta sessiz) · think · sleep · listen (dinlerken) · talk (konuşurken ağız hareketi)
   Yetenekler:
     - Sesli konuşma (cihazın Türkçe sesi) ve sesle dinleme (mikrofon). Sesle sorarsan sesle cevaplar.
     - Hafıza: adın ve kendin hakkında söylediğin işe yarar bilgiler (sadece bu cihazda), sohbet geçmişi.
     - Tur hedefi: her turdan önce "neyi bitireceksin?", tur bitince "bitti mi?" (kutlama kartında).
     - Görev parçalama: büyük işi küçük adımlara böler, adım adım işaretlenir.
     - Not kutusu: odaklanırken aklına takılanı bırakırsın, sonra bakarsın.
     - Günlük enerji kontrolü → tur süresi önerisi. Odaktayken telefona dalıp dönünce nazik karşılama.
     - Gemini anahtarıyla: nottan soru sorup cevabı değerlendirme, sohbet, görev parçalama.
   Dikkat dağıtmamak için: odak turunda kendiliğinden konuşmaz, ses varsayılan kapalı, günde en fazla bir kez seslenir. */
'use strict';
(() => {
  const ON = window.ON || (window.ON = {});
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };
  const K = { hide: 'on-odi-hidden', day: 'on-odi-day', mem: 'on-odi-mem', chat: 'on-odi-chat', plan: 'on-odi-plan', park: 'on-odi-park', intent: 'on-odi-intent', voice: 'on-odi-voice', energy: 'on-odi-energy' };
  const IDLE_MS = 20 * 60000;

  const mv = () => ON.motivation || {};
  const today = () => { try { return mv().today?.() || 0; } catch { return 0; } };
  const goal = () => { try { return mv().goal?.() || 90; } catch { return 90; } };
  const streak = () => { try { return mv().streak?.() || 0; } catch { return 0; } };
  const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)} sa${m % 60 ? ' ' + (m % 60) + ' dk' : ''}` : `${m} dk`);
  const hasKey = () => !!(ON.settings?.key || '').trim();
  const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  const pick = a => a[Math.floor(Math.random() * a.length)];

  /* ---------------- Kalıcı durum ---------------- */
  let mem = Object.assign({ name: '', facts: [] }, LS.get(K.mem, {}));
  let chatLog = LS.get(K.chat, []);
  let plan = LS.get(K.plan, null);           // { title, steps: [{ t, done }] }
  let park = LS.get(K.park, []);             // [{ t, at }]
  let intent = LS.get(K.intent, null);       // { t, step, armed, active, keep }
  const saveMem = () => LS.set(K.mem, mem);
  const saveChat = () => LS.set(K.chat, chatLog.slice(-16));
  const savePlan = () => LS.set(K.plan, plan);
  const savePark = () => LS.set(K.park, park);
  const saveIntent = () => LS.set(K.intent, intent);
  const voiceOn = () => LS.get(K.voice, false) === true;
  const energy = () => { const e = LS.get(K.energy, null); return e && e.day === dayKey() ? e.level : null; };
  const defaultMin = () => ({ low: 10, mid: 25, high: 45 }[energy()] || 25);
  const hi = () => (mem.name ? `, ${esc(mem.name)}` : '');

  function timerInfo() {
    const t = ON.timer?.getState?.();
    if (!t || t.paused) return { focusing: false };
    if (t.kind === 'sw') return { focusing: true, left: null };
    if (t.end > Date.now()) return { focusing: !t.brk, onBreak: !!t.brk, left: Math.ceil((t.end - Date.now()) / 60000) };
    return { focusing: false };
  }

  /* ---------------- Görünüm ---------------- */
  const EYES = {
    open: '<g class="eyes"><ellipse cx="25" cy="33" rx="3.6" ry="4.4"/><ellipse cx="39" cy="33" rx="3.6" ry="4.4"/><circle class="gl" cx="26.3" cy="31.4" r="1.1"/><circle class="gl" cx="40.3" cy="31.4" r="1.1"/></g>',
    wide: '<g class="eyes"><ellipse cx="25" cy="32.5" rx="4.2" ry="5"/><ellipse cx="39" cy="32.5" rx="4.2" ry="5"/><circle class="gl" cx="26.6" cy="30.6" r="1.4"/><circle class="gl" cx="40.6" cy="30.6" r="1.4"/></g>',
    happy: '<g class="eyes arc"><path d="M21.5 34.5q3.5-5 7 0"/><path d="M35.5 34.5q3.5-5 7 0"/></g>',
    flat: '<g class="eyes"><rect x="21.5" y="32" width="7" height="2.8" rx="1.4"/><rect x="35.5" y="32" width="7" height="2.8" rx="1.4"/></g>',
    up: '<g class="eyes"><ellipse cx="26" cy="31" rx="3.2" ry="3.8"/><ellipse cx="40" cy="31" rx="3.2" ry="3.8"/></g>',
    shut: '<g class="eyes arc"><path d="M21.5 33q3.5 3 7 0"/><path d="M35.5 33q3.5 3 7 0"/></g>'
  };
  const MOUTH = {
    smile: '<path class="mouth" d="M28.5 40.5q3.5 2.6 7 0"/>',
    grin: '<path class="mouth" d="M27.5 39.5q4.5 4.2 9 0"/>',
    line: '<path class="mouth" d="M30 41h4"/>',
    o: '<circle class="mouth-o" cx="32" cy="41" r="1.8"/>',
    talk: '<ellipse class="mouth-t" cx="32" cy="41" rx="3.4" ry="2"/>'
  };
  const FACE = {
    idle: ['open', 'smile'], happy: ['happy', 'grin'], focus: ['flat', 'line'], think: ['up', 'o'],
    sleep: ['shut', 'line'], listen: ['wide', 'o'], talk: ['open', 'talk']
  };
  const svg = m => {
    const [e, mo] = FACE[m] || FACE.idle;
    return `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="odiG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g1"/><stop offset="1" class="g2"/></linearGradient></defs>
    <line class="ant-l" x1="32" y1="13" x2="32" y2="6"/><circle class="ant" cx="32" cy="5" r="3"/>
    <rect class="ear" x="4" y="28" width="6" height="12" rx="3"/><rect class="ear" x="54" y="28" width="6" height="12" rx="3"/>
    <rect class="body" x="8" y="12" width="48" height="44" rx="19" fill="url(#odiG)"/>
    <rect class="visor" x="14" y="21" width="36" height="27" rx="12"/>
    <circle class="cheek" cx="18.5" cy="41" r="2.2"/><circle class="cheek" cx="45.5" cy="41" r="2.2"/>
    <g class="look">${EYES[e]}</g>${MOUTH[mo]}${m === 'sleep' ? '<text class="zz" x="47" y="14">z</text>' : ''}</svg>`;
  };

  let root, bot, bubble, curMood = '', lastAct = Date.now(), happyUntil = 0, busy = false;
  let quiz = null, breathTimer = 0, autoHide = 0, mode = 'chat', voiceTurn = false;

  function mood() {
    if (listening) return 'listen';
    if (speaking) return 'talk';
    if (busy) return 'think';
    if (timerInfo().focusing) return 'focus';
    if (Date.now() < happyUntil) return 'happy';
    if (Date.now() - lastAct > IDLE_MS) return 'sleep';
    return 'idle';
  }
  function renderMood() {
    if (!bot) return;
    const m = mood();
    if (m === curMood) return;
    curMood = m;
    bot.innerHTML = svg(m);
    root.dataset.mood = m;
    bot.setAttribute('aria-label', `Odi, çalışma arkadaşın. Bugün ${fmtMin(today())} odaklandın. Konuşmak için dokun.`);
    look(lookX, lookY);
  }
  function cheer(ms = 60000) { happyUntil = Date.now() + ms; renderMood(); }

  // Gözler imleci / son dokunuşu takip eder
  let lookX = 0, lookY = 0, lookRaf = 0;
  function look(x, y) { const g = bot?.querySelector('.look'); if (g) g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`); }
  function onPointerMove(e) {
    if (lookRaf || !bot || root.hidden) return;
    lookRaf = requestAnimationFrame(() => {
      lookRaf = 0;
      if (!['idle', 'happy', 'listen', 'talk'].includes(curMood)) { lookX = lookY = 0; look(0, 0); return; }
      const r = bot.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.5);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
      lookX = (dx / d) * 2.6 * k; lookY = (dy / d) * 1.8 * k;
      look(lookX, lookY);
    });
  }

  /* ---------------- Ses: konuşma (TTS) ---------------- */
  const synth = window.speechSynthesis;
  let trVoice = null, speaking = false, ttsUnlocked = false;
  function pickVoice() {
    if (!synth) return;
    const vs = synth.getVoices().filter(v => /^tr/i.test(v.lang));
    const rank = v => (/natural|online|neural/i.test(v.name) ? 0 : /google/i.test(v.name) ? 1 : /yelda|emel|ahmet|seda|filiz/i.test(v.name) ? 2 : 3) + (v.localService ? 0 : 0.5);
    trVoice = vs.sort((a, b) => rank(a) - rank(b))[0] || null;
  }
  const canSpeak = () => !!(synth && trVoice);
  function unlockTTS() {
    if (ttsUnlocked || !synth) return;
    ttsUnlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch {}
  }
  function speechText(t) {
    return String(t)
      .replace(/\[HATIRLA:[^\]]*\]/gi, '')
      .replace(/\$+([^$]+)\$+/g, (_, m) => m
        .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 bölü $2').replace(/\\sqrt\{([^}]*)\}/g, 'karekök $1')
        .replace(/\^\{?2\}?/g, ' kare').replace(/\^\{?3\}?/g, ' küp').replace(/\^\{?([^}\s]+)\}?/g, ' üssü $1')
        .replace(/'/g, ' türev ').replace(/\\cdot|\\times/g, ' çarpı ').replace(/\\[a-z]+/gi, ' ').replace(/[{}_]/g, ' '))
      .replace(/<[^>]+>/g, ' ').replace(/[*#_`>|~]/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .replace(/\p{Extended_Pictographic}|️|‍/gu, '').replace(/\s+/g, ' ').trim();
  }
  function speak(text, force = false) {
    if (!canSpeak() || !(force || voiceOn())) return;
    try { speakNow(text); } catch { speaking = false; renderMood(); }
  }
  function utter(t, rate = 1.03, pitch = 1.18) {
    const u = new SpeechSynthesisUtterance(t);
    try { u.voice = trVoice; } catch {}
    u.lang = trVoice.lang || 'tr-TR'; u.rate = rate; u.pitch = pitch;
    return u;
  }
  function speakNow(text) {
    const clean = speechText(text);
    if (!clean) return;
    synth.cancel();
    const chunks = clean.match(/[^.!?…]+[.!?…]*\s*/g) || [clean];
    let buf = [], cur = '';
    for (const c of chunks) { if ((cur + c).length > 180 && cur) { buf.push(cur); cur = ''; } cur += c; }
    if (cur.trim()) buf.push(cur);
    buf.forEach((t, i) => {
      const u = utter(t.trim());
      if (i === 0) u.onstart = () => { speaking = true; renderMood(); };
      if (i === buf.length - 1) u.onend = u.onerror = () => { speaking = false; renderMood(); };
      synth.speak(u);
    });
  }
  function hush() { if (synth && (speaking || synth.speaking)) synth.cancel(); speaking = false; }

  /* ---------------- Ses: dinleme (STT) ---------------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false;
  function listen() {
    if (!SR) return;
    if (listening) { rec?.stop(); return; }
    hush(); unlockTTS();
    const input = bubble.querySelector('.odi-in input');
    rec = new SR(); rec.lang = 'tr-TR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let finalText = '';
    rec.onresult = e => {
      let txt = '';
      for (let i = 0; i < e.results.length; i++) { txt += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = txt; }
      if (input) input.value = txt;
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') ON.app?.toast?.('Mikrofon izni gerekli. Tarayıcı ayarlarından izin verebilirsin.', 3500);
      else if (e.error === 'no-speech') ON.app?.toast?.('Seni duyamadım, tekrar dener misin?');
    };
    rec.onend = () => {
      listening = false; root.classList.remove('listening'); renderMood();
      const t = (finalText || input?.value || '').trim();
      if (t) submit(t, true);
    };
    try { rec.start(); listening = true; root.classList.add('listening'); renderMood(); }
    catch { listening = false; }
  }

  /* ---------------- Konuşma balonu ---------------- */
  // acts: [{ id, t, pri, dim }]; opts: { input, mode, auto, speak, wide }
  function say(html, acts = [], opts = {}) {
    clearTimeout(autoHide); stopBreath();
    if (opts.mode) mode = opts.mode;
    const vIcon = !canSpeak() ? '' : `<button type="button" class="odi-hb" data-o="voice" aria-pressed="${voiceOn()}" title="${voiceOn() ? 'Sesi kapat' : 'Sesli konuşsun'}">${voiceOn() ? '🔊' : '🔇'}</button>`;
    bubble.innerHTML = `<div class="odi-hd"><span class="odi-nm">Odi</span>${vIcon}<button type="button" class="odi-hb" data-o="close" aria-label="Kapat">×</button></div>
      <div class="odi-say">${html}</div>
      ${opts.input ? `<form class="odi-in"><input type="text" placeholder="${esc(opts.input)}" maxlength="500" autocomplete="off" enterkeyhint="send" value="${esc(opts.value || '')}">${SR ? '<button type="button" class="odi-mic" data-o="mic" aria-label="Sesle söyle" title="Sesle söyle"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>' : ''}<button type="submit" class="btn pri odi-send" aria-label="Gönder">↑</button></form>` : ''}
      ${acts.length ? `<div class="odi-acts">${acts.map(a => `<button type="button" class="${a.pri ? 'btn pri' : 'btn'}${a.dim ? ' dim' : ''}" data-o="${esc(a.id)}">${a.t}</button>`).join('')}</div>` : ''}`;
    bubble.classList.toggle('wide', !!opts.wide);
    bubble.hidden = false;
    requestAnimationFrame(() => bubble.classList.add('in'));
    if (opts.input && !opts.noFocus && matchMedia('(pointer: fine)').matches) setTimeout(() => bubble.querySelector('.odi-in input')?.focus({ preventScroll: true }), 60);
    if (opts.auto) autoHide = setTimeout(close, opts.auto);
    if (opts.speak) speak(opts.speak, voiceTurn);
  }
  function sayMd(text, acts, opts = {}) {
    say('<div class="odi-md"></div>', acts, opts);
    const el = bubble.querySelector('.odi-md');
    if (ON.mdInto) ON.mdInto(el, text); else el.textContent = text;
    speak(text, voiceTurn);
  }
  function close() {
    clearTimeout(autoHide); stopBreath(); hush();
    if (listening) rec?.abort?.();
    if (!bubble) return;
    bubble.classList.remove('in');
    setTimeout(() => { if (!bubble.classList.contains('in')) bubble.hidden = true; }, 200);
    renderMood();
  }
  const isOpen = () => bubble && !bubble.hidden && bubble.classList.contains('in');

  /* ---------------- Ana menü ---------------- */
  function greeting() {
    const t = today(), g = goal(), s = streak(), h = new Date().getHours();
    const n = mem.name ? ` ${esc(mem.name)}` : '';
    const hey = h < 6 ? `Gece kuşu${n}! 🌙` : h < 12 ? `Günaydın${n}! ☀️` : h < 18 ? `Selam${n}! 👋` : `İyi akşamlar${n}! 🌆`;
    if (t >= g) return `Bugünün hedefi tamam, <b>${fmtMin(t)}</b> çalıştın. Gurur duyabilirsin.`;
    if (t === 0) return `${hey} Bugün henüz başlamadık. Tek bir tur yeter${s > 0 ? `, <b>🔥${s} günlük</b> serin devam eder` : ''}.`;
    return `${hey} Bugün <b>${fmtMin(t)}</b> çalıştın, hedefe <b>${fmtMin(g - t)}</b> kaldı.`;
  }
  function menuActs() {
    const k = hasKey(), left = plan ? plan.steps.filter(s => !s.done).length : 0;
    return [
      { id: 'focus', t: '▶ Odaklanalım', pri: true },
      { id: 'chat', t: '💬 Konuşalım' + (k ? '' : ' 🔑') },
      { id: 'quiz', t: '🧠 Soru sor' + (k ? '' : ' 🔑') },
      { id: 'plan', t: plan ? `🪜 Planım (${plan.steps.length - left}/${plan.steps.length})` : '🪜 Görevi parçala' },
      ...(park.length ? [{ id: 'park', t: `📝 Not kutusu (${park.length})` }] : []),
      { id: 'breath', t: '🫁 1 dk nefes' },
      { id: 'tip', t: '💡 Taktik' },
      { id: 'more', t: '⚙', dim: true }
    ];
  }
  function openMenu() {
    const ti = timerInfo();
    quiz = null;
    if (ti.focusing) {
      say(`Şşş… odaklanıyorsun 🤫 ${ti.left ? `<b>${ti.left} dk</b> kaldı.` : ''}${intent?.active ? `<br><span class="hint small">🎯 ${esc(intent.t)}</span>` : ''}<br>Aklına başka bir şey takıldıysa buraya bırak, tur bitince bakarız.`,
        [{ id: 'close', t: 'Odaklanmaya dön', pri: true }], { input: 'Aklına takılanı yaz…', mode: 'park', noFocus: true });
      return;
    }
    if (ti.onBreak) {
      say(`Moladasın ☕ <b>${ti.left} dk</b> kaldı. Kalk, su iç, biraz esne. Ekrandan uzak durmak en iyisi.`, [{ id: 'breath', t: '🫁 1 dk nefes' }, { id: 'close', t: 'Tamam' }]);
      return;
    }
    if (!mem.name && !LS.get('on-odi-intro', false)) return intro();
    say(greeting(), menuActs());
  }
  function intro() {
    LS.set('on-odi-intro', true);
    say('Merhaba! Ben <b>Odi</b> 🤖 Ders çalışırken yanında olacak robot arkadaşınım. Odaklanmana, işleri küçük parçalara bölmene ve dağıldığında geri dönmene yardım ederim.<br><br>Sana nasıl hitap edeyim?',
      [{ id: 'menu', t: 'Sonra söylerim', dim: true }], { input: 'Adın…', mode: 'name' });
  }

  /* ---------------- Odak turu + hedef ---------------- */
  function focusFlow() {
    const next = plan?.steps.findIndex(s => !s.done) ?? -1;
    const d = defaultMin();
    const acts = [];
    if (next >= 0) acts.push({ id: 'usestep', t: '🎯 ' + esc(plan.steps[next].t.length > 34 ? plan.steps[next].t.slice(0, 32) + '…' : plan.steps[next].t) });
    for (const m of [10, 25, 45]) acts.push({ id: 'go:' + m, t: `▶ ${m} dk`, pri: m === d });
    say('Bu turda <b>neyi</b> bitireceksin? Tek, küçük bir şey yaz. İstersen boş bırakıp başla.', acts, { input: 'Örn. 2. bölümün özetini çıkar', mode: 'intent' });
  }
  function startFocus(min, text, step = -1) {
    text = (text || '').trim();
    if (text && step < 0 && plan) step = plan.steps.findIndex(s => !s.done && s.t === text);
    intent = text ? { t: text, step, armed: true } : null;
    saveIntent();
    close();
    ON.timer?.start?.(min);
  }

  /* ---------------- Plan (görev parçalama) ---------------- */
  function showPlan(msg = '') {
    if (!plan) return planNew();
    const done = plan.steps.filter(s => s.done).length, all = plan.steps.length;
    const next = plan.steps.findIndex(s => !s.done);
    say(`${msg ? msg + '<br>' : ''}<div class="odi-plan"><div class="pt">🎯 ${esc(plan.title)} <small>${done}/${all}</small></div>
      <div class="pbar"><i style="width:${Math.round(100 * done / Math.max(1, all))}%"></i></div>
      ${plan.steps.map((s, i) => `<button type="button" class="ps${s.done ? ' done' : ''}${i === next ? ' next' : ''}" data-o="step:${i}"><span class="ck"></span><span>${esc(s.t)}</span></button>`).join('')}</div>`,
      [...(next >= 0 ? [{ id: 'gostep', t: '▶ Sıradaki adıma başla', pri: true }] : []), { id: 'plannew', t: '＋ Yeni plan' }, { id: 'menu', t: 'Geri', dim: true }],
      { input: hasKey() ? '' : 'Adım ekle…', mode: 'addstep', noFocus: true, wide: true });
  }
  function planNew() {
    say(hasKey()
      ? 'Büyük görünen işi yaz, birlikte küçük adımlara bölelim. Örn. <i>“Yarınki fizik sınavına çalışmam lazım”</i>.'
      : 'Plan başlığını yaz (örn. “Fizik sınavı”). Sonra adımları tek tek eklersin.',
      [{ id: 'menu', t: 'Geri', dim: true }], { input: 'Büyük görev…', mode: 'plan' });
  }
  async function planCreate(text) {
    if (!hasKey()) { plan = { title: text, steps: [] }; savePlan(); return showPlan('Şimdi adımları ekle 👇'); }
    thinking('Parçalara bölüyorum…');
    const prompt = `${persona()}\nÖğrencinin görevi: "${text}"\nBu görevi DEHB'li bir öğrencinin bunalmadan yapabileceği 3-6 küçük, somut adıma böl. İlk adım 2 dakikada başlanabilecek kadar kolay olsun. Her adım en fazla 9 kelime, emir kipinde.\nSADECE şu biçimde JSON döndür: {"title":"kısa başlık","steps":["...","..."]}`;
    try {
      const raw = await ask([{ text: prompt }]);
      const j = JSON.parse((raw.match(/\{[\s\S]*\}/) || ['{}'])[0]);
      const steps = (j.steps || []).map(s => String(s).trim()).filter(Boolean).slice(0, 8);
      if (!steps.length) throw new Error('Plan çıkaramadım, biraz daha açık yazar mısın?');
      plan = { title: String(j.title || text).slice(0, 60), steps: steps.map(t => ({ t, done: false })) };
      savePlan();
      showPlan('İşte planın. Sadece <b>ilk adıma</b> odaklan, gerisi sonra 💪');
      speak(`İşte planın. İlk adım: ${steps[0]}`, voiceTurn);
    } catch (err) { aiError(err); }
  }
  function toggleStep(i) {
    const s = plan?.steps[i];
    if (!s) return;
    s.done = !s.done; savePlan();
    if (plan.steps.every(x => x.done)) {
      cheer(120000);
      say(`🎉 <b>${esc(plan.title)}</b> planını bitirdin! Bu büyük bir iş. Kendini ödüllendir.`, [{ id: 'planclear', t: 'Planı kapat', pri: true }, { id: 'plan', t: 'Listeye bak' }], { speak: `Harika${mem.name ? ' ' + mem.name : ''}! ${plan.title} planını bitirdin.` });
      return;
    }
    if (s.done) cheer(30000);
    showPlan(s.done ? pick(['Bir adım daha tamam ✓', 'Süper, devam ✓', 'İşte böyle ✓']) : '');
  }

  /* ---------------- Not kutusu ---------------- */
  function showPark() {
    if (!park.length) return say('Not kutun boş. Odaklanırken aklına takılanları buraya bırakabilirsin.', [{ id: 'menu', t: 'Geri' }]);
    say(`<b>📝 Not kutun</b><div class="odi-park">${park.map((p, i) => `<div class="pk"><span>${esc(p.t)}</span><button type="button" class="odi-hb" data-o="unpark:${i}" aria-label="Sil">×</button></div>`).join('')}</div>`,
      [{ id: 'parkclear', t: 'Hepsini sil', dim: true }, { id: 'menu', t: 'Geri' }], { input: 'Not ekle…', mode: 'park', noFocus: true, wide: true });
  }

  /* ---------------- Taktikler ---------------- */
  const TIPS = [
    'Başlamak en zor kısmı. Sadece <b>5 dakika</b> dene; çoğu zaman devamı kendiliğinden gelir.',
    'Telefonu başka odaya koy, en azından ters çevir. Görmediğin şey seni çağırmaz.',
    'Büyük konuyu tek bir küçük göreve indir: “3. sayfadaki 2 örneği çöz” gibi.',
    'Aklına gelen alakasız şeyleri not kutuma bırak. Kafan boşalır, sonra bakarsın.',
    'Bir konuyu birine anlatır gibi sesli tekrar et. Takıldığın yer, eksiğin olan yer.',
    'Masanda sadece o anki dersin kalsın. Gözün ne görürse aklın oraya gider.',
    'Molada ekrana bakma: su iç, pencereden dışarı bak, biraz yürü.',
    'Zor konuyu enerjinin en yüksek olduğu saate koy, kolay işleri yorgunken yap.',
    'Bitirdiğin her turu kutla. Beynin ödülü sever, sonraki tura daha kolay başlarsın.',
    'Okumak yerine kendine soru sor. Hatırlamaya çalışmak çok daha kalıcıdır.',
    'Sıkıldıysan konuyu değiştirme, çalışma şeklini değiştir: yazmak yerine çiz, şema yap.',
    'Odak müziğini aç ve hep aynı sesi kullan. Beynin zamanla o sesi “çalışma zamanı” diye tanır.'
  ];
  let tipIdx = Math.floor(Math.random() * TIPS.length);

  /* ---------------- Nefes ---------------- */
  function stopBreath() { clearInterval(breathTimer); breathTimer = 0; }
  function breath() {
    say(`<div class="odi-breath"><div class="orb"></div><div class="bt">Hazırlan…</div></div>`, [{ id: 'close', t: 'Bitir' }]);
    const orb = bubble.querySelector('.orb'), bt = bubble.querySelector('.bt');
    const steps = [['Nefes al', 'in'], ['Tut', 'in'], ['Yavaşça ver', 'out'], ['Bekle', 'out']];
    let i = 0;
    const tick = () => {
      if (!bt.isConnected) return stopBreath();
      if (i >= 16) {
        stopBreath(); cheer();
        say('Harika 💙 Zihnin biraz daha sakin. Hazırsan bir tur başlatalım mı?', [{ id: 'focus', t: '▶ Odaklanalım', pri: true }, { id: 'close', t: 'Sonra' }], { speak: 'Harika. Zihnin biraz daha sakin.' });
        return;
      }
      const [label, cls] = steps[i % 4];
      bt.textContent = label; orb.className = 'orb ' + cls; i++;
      if (voiceOn() && canSpeak()) { try { synth.cancel(); synth.speak(utter(label, 0.85, 1.05)); } catch {} }
    };
    setTimeout(tick, 600);
    breathTimer = setInterval(tick, 4000);
  }

  /* ---------------- Enerji kontrolü ---------------- */
  function energyCheck() {
    const n = mem.name ? ` ${esc(mem.name)}` : '';
    say(`Merhaba${n} 👋 Bugün enerjin nasıl?`, [{ id: 'en:low', t: '🪫 Düşük' }, { id: 'en:mid', t: '🙂 İdare eder' }, { id: 'en:high', t: '⚡ Yüksek' }], { auto: 20000 });
  }
  function setEnergy(level) {
    LS.set(K.energy, { day: dayKey(), level });
    const s = streak(), t = today();
    const tail = t === 0 && s > 0 ? ` 🔥 ${s} günlük serin var, bugün bir tur onu korur.` : '';
    const msg = {
      low: 'Anlıyorum, böyle günler olur. Bugün küçük gidelim: sadece <b>10 dakika</b>. Başlamak en zor kısmı, gerisi kolaylaşır.',
      mid: 'Güzel. Klasik bir <b>25 dakikalık</b> tur iyi gider. Önce en kolay işle ısınabilirsin.',
      high: 'Süper! Enerjin yüksekken en zor konuya gir. <b>45 dakikalık</b> derin bir tura ne dersin?'
    }[level];
    say(msg + tail, [{ id: 'focus', t: `▶ ${defaultMin()} dk başlayalım`, pri: true }, { id: 'close', t: 'Sonra' }], { speak: msg });
  }

  /* ---------------- Yapay zekâ ---------------- */
  function persona() {
    return `Bu konuşmada sen "Odi"sin: DEHB'li ve odaklanmakta zorlanan öğrencilerin uygulamadaki robot çalışma arkadaşı.
Karakterin: sıcak, sabırlı, esprili ama abartısız; yargılamazsın, utandırmazsın. DEHB'yi iyi bilirsin: görev başlatma zorluğu, zaman körlüğü, dikkat dağınıklığı, aşırı odak, motivasyon dalgalanması. Somut, küçük adımlar önerirsin.
Türkçe, kısa yaz. Uzun giriş yok. En fazla 1 emoji; 🤖 kullanma. Matematik varsa LaTeX ($...$).
${mem.name ? `Öğrencinin adı: ${mem.name}. Ara sıra adıyla hitap et.` : ''}
${mem.facts.length ? `Öğrenci hakkında bildiklerin:\n- ${mem.facts.join('\n- ')}` : ''}`;
  }
  function ctxLine() {
    const ti = timerInfo(), next = plan?.steps.find(s => !s.done);
    return `Durum: bugün ${today()} dk odaklandı, günlük hedef ${goal()} dk, seri ${streak()} gün, saat ${new Date().toTimeString().slice(0, 5)}` +
      `${ti.onBreak ? ', şu an molada' : ''}${energy() ? `, bugünkü enerjisi: ${{ low: 'düşük', mid: 'orta', high: 'yüksek' }[energy()]}` : ''}, açık defter: "${ON.app?.nb?.title || '—'}"` +
      `${plan ? `, planı: "${plan.title}" (${plan.steps.filter(s => s.done).length}/${plan.steps.length}${next ? `, sıradaki: ${next.t}` : ''})` : ''}` +
      `${park.length ? `, not kutusunda ${park.length} not var` : ''}.`;
  }
  async function ask(parts) {
    busy = true; renderMood();
    try { return (await ON.gemini(ON.settings, parts)).text; }
    finally { busy = false; renderMood(); }
  }
  function thinking(msg = 'Düşünüyorum…') { say(`<span class="odi-dots">${esc(msg)}</span>`); }
  function aiError(err) {
    say(`Hmm, olmadı 😕<br><span class="hint small">${esc(err?.message || err)}</span>`, [{ id: 'menu', t: 'Geri' }, { id: 'close', t: 'Kapat' }]);
  }
  function needKey() {
    say('Bunun için Ayarlar’a bir Gemini API anahtarı eklemen gerekiyor. Ücretsiz alınabiliyor ve sadece bu cihazda saklanıyor.',
      [{ id: 'settings', t: '🔑 Ayarları aç', pri: true }, { id: 'menu', t: 'Geri' }]);
  }
  // Modelin [HATIRLA: ...] notlarını hafızaya alır, metinden çıkarır
  function absorb(text) {
    const found = [];
    const clean = String(text).replace(/\[HATIRLA:\s*([^\]]+)\]/gi, (_, f) => { found.push(f.trim()); return ''; }).trim();
    for (const f of found) {
      if (!f || mem.facts.some(x => x.toLowerCase() === f.toLowerCase())) continue;
      mem.facts.push(f.slice(0, 140));
    }
    if (found.length) { mem.facts = mem.facts.slice(-20); saveMem(); }
    return { clean, learned: found.length > 0 };
  }

  async function quizStart(topic) {
    if (!hasKey()) return needKey();
    let img = null;
    if (!topic) {
      thinking('Sayfana bakıyorum…');
      try { img = await ON.app?.contextImage?.(); } catch { img = null; }
      if (!img) {
        quiz = null;
        say('Bu sayfa boş görünüyor. Hangi konudan sorayım?', [{ id: 'menu', t: 'Geri', dim: true }], { input: 'Örn. türev, hücre bölünmesi…', mode: 'quiztopic' });
        return;
      }
    }
    thinking('Bir soru hazırlıyorum…');
    const prompt = `${persona()}\n${ctxLine()}\n` + (img
      ? 'Bu not sayfasına bak ve öğrenciye sayfadaki içerikten TEK bir kısa soru sor (en fazla 2 cümle). Ezber değil anlamaya yönelik olsun, cevabı 1-2 cümlede verilebilsin. Sadece soruyu yaz, cevabı verme.'
      : `Konu: ${topic}\nBu konudan öğrenciye TEK bir kısa soru sor (en fazla 2 cümle). Anlamaya yönelik olsun, cevabı 1-2 cümlede verilebilsin. Sadece soruyu yaz.`);
    const parts = img ? [{ inline_data: { mime_type: img.mime, data: img.b64 } }, { text: prompt }] : [{ text: prompt }];
    try {
      const q = await ask(parts);
      quiz = { q, img, topic };
      sayMd(q, [{ id: 'reveal', t: 'Bilmiyorum, göster', dim: true }, { id: 'quiz', t: '↻ Başka soru' }], { input: 'Cevabını yaz ya da söyle…', mode: 'quizans' });
    } catch (err) { aiError(err); }
  }
  async function quizAnswer(ans) {
    if (!quiz?.q) return;
    thinking('Cevabına bakıyorum…');
    const prompt = `${persona()}\nSoru: ${quiz.q}\nÖğrencinin cevabı: ${ans || '(bilmiyorum dedi)'}\n` +
      (ans ? 'Cevabı nazikçe değerlendir. Doğruysa kısaca tebrik et ve bir cümleyle pekiştir. Eksik ya da yanlışsa suçlamadan, doğrusunu 2-3 kısa cümleyle açıkla. En fazla 70 kelime. En başa tek kelime yaz: DOĞRU, KISMEN veya YANLIŞ, sonra yeni satır.'
           : 'Doğru cevabı 2-3 kısa, anlaşılır cümleyle açıkla ve bilmemenin sorun olmadığını tek cümleyle söyle. En fazla 70 kelime.');
    const parts = quiz.img ? [{ inline_data: { mime_type: quiz.img.mime, data: quiz.img.b64 } }, { text: prompt }] : [{ text: prompt }];
    try {
      let r = await ask(parts);
      const m = r.match(/^\s*\**(DOĞRU|KISMEN|YANLIŞ)\**[.:!]?\s*\n?/i);
      if (m) r = r.slice(m[0].length);
      if (m && /DOĞRU/i.test(m[1])) cheer(45000);
      quiz = { img: quiz.img, topic: quiz.topic };
      sayMd(r, [{ id: 'quizagain', t: '🧠 Bir soru daha', pri: true }, { id: 'close', t: 'Yeter, teşekkürler' }]);
    } catch (err) { aiError(err); }
  }

  async function chatSend(msg) {
    if (!hasKey()) return needKey();
    chatLog.push({ w: 'u', t: msg }); saveChat();
    thinking();
    const hist = chatLog.slice(-10).map(m => `${m.w === 'u' ? 'Öğrenci' : 'Odi'}: ${m.t}`).join('\n');
    const prompt = `${persona()}\n${ctxLine()}
Kurallar: En fazla 70 kelime. Ders sorusuysa açık ve adım adım anlat. Motivasyonu düşükse anlayışla karşıla, küçük ve somut bir sonraki adım öner (ör. 10 dk'lık bir tur). Uygulamada odak sayacı, odak müziği, görev parçalama planı, not kutusu ve nefes egzersizi var; uygunsa öner.
Öğrenci kendisi hakkında kalıcı ve işe yarar bir bilgi verdiyse (adı, okulu/bölümü, çalıştığı ders, sınav tarihi, zorlandığı şey, sevdiği çalışma şekli) cevabın en sonuna ayrı satırda [HATIRLA: kısa bilgi] ekle. Yoksa ekleme. Bilinenleri tekrar ekleme.

Konuşma:
${hist}
Odi:`;
    try {
      const { clean, learned } = absorb(await ask([{ text: prompt }]));
      chatLog.push({ w: 'o', t: clean }); saveChat();
      sayMd(clean, [{ id: 'menu', t: 'Menü', dim: true }], { input: 'Odi’ye yaz ya da söyle…', mode: 'chat' });
      if (learned) bubble.querySelector('.odi-say')?.insertAdjacentHTML('beforeend', '<div class="hint small odi-learn">🧠 Bunu hatırlayacağım.</div>');
    } catch (err) { chatLog.pop(); saveChat(); aiError(err); }
  }

  function showMore() {
    const v = canSpeak() ? [{ id: 'voice2', t: voiceOn() ? '🔊 Ses: açık' : '🔇 Ses: kapalı' }] : [];
    say(`<b>Odi ayarları</b><br><span class="hint small">${canSpeak() ? `Ses: ${esc(trVoice.name)}` : 'Bu cihazda Türkçe konuşma sesi bulunamadı.'}${SR ? '' : '<br>Bu tarayıcı sesle dinlemeyi desteklemiyor; yazarak konuşabilirsin.'}</span>`,
      [...v, { id: 'memory', t: '🧠 Hakkımda bildiklerin' }, { id: 'rename', t: '✏️ Adımı değiştir' }, { id: 'hide', t: '🙈 Odi’yi gizle' }, { id: 'menu', t: 'Geri', dim: true }]);
  }
  function showMemory() {
    const items = [...(mem.name ? [`Adın: ${mem.name}`] : []), ...mem.facts];
    say(items.length
      ? `<b>🧠 Hakkında bildiklerim</b><div class="odi-park">${mem.facts.map((f, i) => `<div class="pk"><span>${esc(f)}</span><button type="button" class="odi-hb" data-o="forget:${i}" aria-label="Unut">×</button></div>`).join('')}${mem.name ? `<div class="pk"><span>Adın: ${esc(mem.name)}</span></div>` : ''}</div><span class="hint small">Bunlar sadece bu cihazda saklanır.</span>`
      : 'Henüz senin hakkında bir şey bilmiyorum. Sohbet ettikçe adını, derslerini, sınav tarihlerini hatırlarım. Hepsi sadece bu cihazda kalır.',
      [...(items.length ? [{ id: 'forgetall', t: 'Her şeyi unut', dim: true }] : []), { id: 'more', t: 'Geri' }], { wide: true });
  }

  /* ---------------- Eylemler ---------------- */
  function act(id) {
    lastAct = Date.now();
    const [a, arg] = id.split(':');
    switch (a) {
      case 'close': close(); break;
      case 'menu': openMenu(); break;
      case 'more': showMore(); break;
      case 'voice': case 'voice2': {
        LS.set(K.voice, !voiceOn());
        if (voiceOn()) { unlockTTS(); speak(pick(['Tamam, artık sesli konuşuyorum.', 'Sesim açık, hazırım!'])); } else hush();
        const hb = bubble.querySelector('[data-o="voice"]');
        if (hb) { hb.textContent = voiceOn() ? '🔊' : '🔇'; hb.setAttribute('aria-pressed', voiceOn()); }
        if (a === 'voice2') showMore();
        break;
      }
      case 'mic': listen(); break;
      case 'focus': focusFlow(); break;
      case 'go': startFocus(+arg || 25, bubble.querySelector('.odi-in input')?.value); break;
      case 'usestep': { const i = plan?.steps.findIndex(s => !s.done); const inp = bubble.querySelector('.odi-in input'); if (inp && i >= 0) { inp.value = plan.steps[i].t; inp.focus(); } break; }
      case 'gostep': { const i = plan.steps.findIndex(s => !s.done); if (i >= 0) { focusFlow(); const inp = bubble.querySelector('.odi-in input'); if (inp) inp.value = plan.steps[i].t; } break; }
      case 'breath': breath(); break;
      case 'tip': tipIdx = (tipIdx + 1) % TIPS.length; say('💡 ' + TIPS[tipIdx], [{ id: 'tip', t: 'Bir tane daha' }, { id: 'focus', t: '▶ Deneyelim', pri: true }], { speak: TIPS[tipIdx] }); break;
      case 'quiz': quizStart(); break;
      case 'quizagain': quizStart(quiz?.img ? null : quiz?.topic); break;
      case 'reveal': quizAnswer(''); break;
      case 'chat':
        if (!hasKey()) return needKey();
        say(chatLog.length ? `Kaldığımız yerden devam edelim${hi()}. Ne düşünüyorsun?` : 'Bir ders sorusu sorabilir ya da nasıl hissettiğini anlatabilirsin. Dinliyorum 🙂',
          chatLog.length ? [{ id: 'chatnew', t: 'Yeni sohbet', dim: true }, { id: 'menu', t: 'Geri', dim: true }] : [{ id: 'menu', t: 'Geri', dim: true }], { input: 'Odi’ye yaz ya da söyle…', mode: 'chat' });
        break;
      case 'chatnew': chatLog = []; saveChat(); act('chat'); break;
      case 'plan': showPlan(); break;
      case 'plannew': planNew(); break;
      case 'planclear': plan = null; savePlan(); openMenu(); break;
      case 'step': toggleStep(+arg); break;
      case 'park': showPark(); break;
      case 'unpark': park.splice(+arg, 1); savePark(); showPark(); break;
      case 'parkclear': park = []; savePark(); openMenu(); break;
      case 'en': setEnergy(arg); break;
      case 'memory': showMemory(); break;
      case 'forget': mem.facts.splice(+arg, 1); saveMem(); showMemory(); break;
      case 'forgetall': mem = { name: '', facts: [] }; saveMem(); chatLog = []; saveChat(); say('Tamam, hepsini unuttum. Yeni bir sayfa 🙂', [{ id: 'menu', t: 'Menü' }]); break;
      case 'rename': say('Sana nasıl hitap edeyim?', [{ id: 'more', t: 'Geri', dim: true }], { input: 'Adın…', mode: 'name', value: mem.name }); break;
      case 'settings': close(); ON.app?.openSettings?.(); break;
      case 'hide': setHidden(true); ON.app?.toast?.('Odi gizlendi. Üstteki hedef halkasından geri getirebilirsin.', 3000); break;
    }
  }
  function submit(text, byVoice = false) {
    text = String(text || '').trim();
    voiceTurn = byVoice;
    lastAct = Date.now();
    if (!text && mode !== 'intent') return;
    switch (mode) {
      case 'name': {
        const n = text.replace(/^(benim\s+)?(ad[ıi]m|ismim)\s*/i, '').replace(/^ben\s+/i, '').replace(/[.!,]+$/, '').trim().split(/\s+/)[0] || '';
        mem.name = n ? n.charAt(0).toLocaleUpperCase('tr') + n.slice(1, 20) : ''; saveMem();
        cheer(20000);
        const m = mem.name ? `Memnun oldum ${mem.name}!` : 'Tamam!';
        say(`${esc(m)} 🙌 Ne zaman istersen bana dokun. Başlamak zor gelirse birlikte küçük bir adım seçeriz.`, menuActs(), { speak: m });
        break;
      }
      case 'intent': startFocus(defaultMin(), text); break;
      case 'park': {
        park.push({ t: text.slice(0, 200), at: Date.now() }); savePark();
        if (timerInfo().focusing) say('Kenara koydum ✓ Sen odaklanmaya dön, tur bitince buradayım.', [], { auto: 2600 });
        else showPark();
        break;
      }
      case 'plan': planCreate(text); break;
      case 'addstep': if (plan) { plan.steps.push({ t: text.slice(0, 120), done: false }); savePlan(); showPlan(); } break;
      case 'quiztopic': quizStart(text); break;
      case 'quizans': quizAnswer(text); break;
      default: chatSend(text);
    }
  }

  /* ---------------- Kutlama kartı entegrasyonu (motivation.js) ---------------- */
  function cardExtra(detail) {
    if (detail?.break) return '';
    let h = '';
    if (intent?.active) h += `<div class="mv-intent" data-odi-box><span>🎯 <b>${esc(intent.t)}</b> bitti mi?</span><div class="row"><button type="button" class="btn sm" data-odi="done">✅ Bitti</button><button type="button" class="btn sm" data-odi="half">⏳ Devam edecek</button></div></div>`;
    if (park.length) h += `<button type="button" class="mv-park" data-odi="park">📝 Not kutunda ${park.length} not var</button>`;
    return h;
  }
  function cardAction(a) {
    if (a === 'park') { ON.celebrate?.hide?.(); setHidden(false); showPark(); return null; }
    if (a === 'done') {
      if (intent?.step >= 0 && plan?.steps[intent.step] && plan.steps[intent.step].t === intent.t) { plan.steps[intent.step].done = true; savePlan(); }
      intent = null; saveIntent(); cheer(90000);
      const left = plan ? plan.steps.filter(s => !s.done).length : 0;
      const m = pick(['Süper, bir iş daha bitti!', 'İşte bu! Listeden bir şey eksildi.', 'Harika, adım adım ilerliyorsun.']);
      speak(m);
      return `<div class="mv-intent ok">✅ ${m}${plan && left ? ` <span class="hint small">Planında ${left} adım kaldı.</span>` : ''}</div>`;
    }
    if (a === 'half') {
      if (intent) { intent.keep = true; saveIntent(); }
      return '<div class="mv-intent">Sorun değil, sonraki turda kaldığın yerden devam edersin 💪</div>';
    }
    return null;
  }

  /* ---------------- Kurulum ---------------- */
  function setHidden(h) {
    LS.set(K.hide, h ? true : null);
    close();
    if (root) root.hidden = h;
  }
  const isHidden = () => LS.get(K.hide, false) === true;

  function daily() {
    // Günde en fazla bir kez, odak dışında: tanışma ya da enerji kontrolü
    if (isHidden() || isOpen()) return;
    const ti = timerInfo();
    if (ti.focusing || ti.onBreak) return;
    if (LS.get(K.day, '') === dayKey()) return;
    LS.set(K.day, dayKey());
    if (!mem.name && !LS.get('on-odi-intro', false)) {
      say('Merhaba, ben Odi 👋 Ders çalışırken yanındayım. Tanışmak için bana dokun.', [{ id: 'menu', t: 'Tanışalım', pri: true }, { id: 'close', t: 'Sonra' }], { auto: 14000 });
      return;
    }
    energyCheck();
  }

  // Odaktayken başka uygulamaya/sekmeye geçip dönünce nazik karşılama
  let hiddenAt = 0;
  function onVisibility() {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0;
    const ti = timerInfo();
    if (away < 90000 || !ti.focusing || isHidden() || isOpen()) return;
    const m = `Tekrar hoş geldin${mem.name ? ' ' + mem.name : ''} 👋 ${ti.left ? `${ti.left} dakika kaldı, ` : ''}kaldığın yerden devam.`;
    say(esc(m), [], { auto: 5000 });
  }

  function build() {
    if ($('odi')) return;
    root = document.createElement('div');
    root.id = 'odi'; root.className = 'odi'; root.dataset.ui = '';
    root.innerHTML = `<div class="odi-bubble" role="dialog" aria-label="Odi" hidden></div><button type="button" class="odi-bot"></button>`;
    document.body.appendChild(root);
    bot = root.querySelector('.odi-bot'); bubble = root.querySelector('.odi-bubble');
    root.hidden = isHidden();
    root.addEventListener('pointerdown', e => { e.stopPropagation(); unlockTTS(); });
    bot.addEventListener('click', e => { e.stopPropagation(); lastAct = Date.now(); if (isOpen()) close(); else { voiceTurn = false; openMenu(); } renderMood(); });
    bubble.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-o]'); if (b) act(b.dataset.o); });
    bubble.addEventListener('submit', e => { e.preventDefault(); const i = bubble.querySelector('.odi-in input'); if (i) submit(i.value, false); });
    bubble.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    document.addEventListener('pointerdown', e => { lastAct = Date.now(); if (isOpen() && !root.contains(e.target) && !breathTimer && !busy && !listening) close(); }, true);
    document.addEventListener('keydown', () => { lastAct = Date.now(); }, true);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    if (synth) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice); }
    renderMood();
    setInterval(renderMood, 15000);
    setTimeout(daily, 5000);
  }

  ON.odi = {
    open: openMenu, close, show: () => setHidden(false), hide: () => setHidden(true), hidden: isHidden,
    cardExtra, cardAction, say: (t, force) => speak(t, force)
  };

  function init() {
    build();
    const onStart = e => {
      const d = e?.detail || e;
      quiz = null; lastAct = Date.now();
      if (!d?.break) {
        if (intent && (intent.armed || intent.keep)) { intent.active = true; intent.armed = intent.keep = false; } else intent = null;
        saveIntent();
      }
      if (!(isOpen() && mode === 'park')) close();
      setTimeout(renderMood, 50);
    };
    const onDone = d => {
      lastAct = Date.now();
      if (isOpen()) close();
      if (!d?.break) { cheer(90000); speak(pick([`Tur bitti${mem.name ? ' ' + mem.name : ''}, harika iş!`, 'Bir tur daha tamam. Kendinle gurur duy!', 'Süper, odak turunu bitirdin!'])); }
      else speak('Mola bitti. Hazırsan devam edelim.');
      setTimeout(renderMood, 100);
    };
    if (ON.bus) { ON.bus.on('on-timer-start', onStart); ON.bus.on('on-timer-done', onDone); }
    else { window.addEventListener('on-timer-start', onStart); window.addEventListener('on-timer-done', e => onDone(e.detail)); }
  }
  if (ON.registerModule) ON.registerModule({ id: 'odi', init });
  else document.addEventListener('DOMContentLoaded', init);
})();
