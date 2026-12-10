/* odi.js — Odi: küçük çalışma arkadaşı robot
   - Sağ altta duran, nefes alan, göz kırpan küçük bir robot. Ruh hali çalışmana göre değişir:
     odaklanırken sakin ve sessiz, tur bitince mutlu, uzun süre işlem yoksa uykulu.
   - Dokununca konuşur. Gemini anahtarı olanlara sayfadaki nottan soru sorar, cevabı değerlendirir, sohbet eder.
     Anahtarı olmayanlarda da çalışır: tur başlatma, 1 dk nefes, çalışma taktikleri, günün özeti.
   - Dikkat dağıtmamak için odak turu sırasında kendiliğinden asla konuşmaz; günde en fazla bir kez hatırlatır. */
'use strict';
(() => {
  const ON = window.ON || (window.ON = {});
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const HIDE_KEY = 'on-odi-hidden', NUDGE_KEY = 'on-odi-nudge';
  const IDLE_MS = 20 * 60000;

  const mv = () => ON.motivation || {};
  const today = () => { try { return mv().today?.() || 0; } catch { return 0; } };
  const goal = () => { try { return mv().goal?.() || 90; } catch { return 90; } };
  const streak = () => { try { return mv().streak?.() || 0; } catch { return 0; } };
  const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)} sa${m % 60 ? ' ' + (m % 60) + ' dk' : ''}` : `${m} dk`);
  const hasKey = () => !!(ON.settings?.key || '').trim();
  const dayKey = () => new Date().toISOString().slice(0, 10);

  function timerInfo() {
    const t = ON.timer?.getState?.();
    if (!t || t.paused) return { focusing: false };
    if (t.kind === 'sw') return { focusing: true, left: null };
    if (t.end > Date.now()) return { focusing: !t.brk, onBreak: !!t.brk, left: Math.ceil((t.end - Date.now()) / 60000) };
    return { focusing: false };
  }

  /* ---------------- Görünüm ---------------- */
  const FACES = {
    idle:  `<g class="eyes"><ellipse cx="25" cy="33" rx="3.6" ry="4.4"/><ellipse cx="39" cy="33" rx="3.6" ry="4.4"/></g><path class="mouth" d="M28.5 40.5q3.5 2.6 7 0"/>`,
    happy: `<g class="eyes arc"><path d="M21.5 34.5q3.5-5 7 0"/><path d="M35.5 34.5q3.5-5 7 0"/></g><path class="mouth" d="M27.5 39.5q4.5 4.2 9 0"/>`,
    focus: `<g class="eyes"><rect x="21.5" y="32" width="7" height="2.8" rx="1.4"/><rect x="35.5" y="32" width="7" height="2.8" rx="1.4"/></g><path class="mouth" d="M30 41h4"/>`,
    think: `<g class="eyes"><ellipse cx="25" cy="31.5" rx="3.2" ry="3.8"/><ellipse cx="39" cy="31.5" rx="3.2" ry="3.8"/></g><circle class="mouth-o" cx="32" cy="41" r="1.8"/>`,
    sleep: `<g class="eyes arc"><path d="M21.5 33q3.5 3 7 0"/><path d="M35.5 33q3.5 3 7 0"/></g><path class="mouth" d="M30 41h4"/><text class="zz" x="47" y="14">z</text>`
  };
  const svg = face => `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="odiG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g1"/><stop offset="1" class="g2"/></linearGradient></defs>
    <line class="ant-l" x1="32" y1="13" x2="32" y2="6"/><circle class="ant" cx="32" cy="5" r="3"/>
    <rect class="ear" x="4" y="28" width="6" height="12" rx="3"/><rect class="ear" x="54" y="28" width="6" height="12" rx="3"/>
    <rect class="body" x="8" y="12" width="48" height="44" rx="19" fill="url(#odiG)"/>
    <rect class="visor" x="14" y="21" width="36" height="27" rx="12"/>
    <circle class="cheek" cx="18.5" cy="41" r="2.2"/><circle class="cheek" cx="45.5" cy="41" r="2.2"/>
    <g class="face">${FACES[face] || FACES.idle}</g></svg>`;

  let root, bot, bubble, curMood = '', lastAct = Date.now(), happyUntil = 0, busy = false;
  let chat = [], quiz = null, breathTimer = 0, autoHide = 0;

  function mood() {
    if (busy) return 'think';
    const ti = timerInfo();
    if (ti.focusing) return 'focus';
    if (Date.now() < happyUntil || today() >= goal() && Date.now() - lastAct < 60000 * 3) return 'happy';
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
    const t = today();
    bot.setAttribute('aria-label', `Odi — çalışma arkadaşın. Bugün ${fmtMin(t)} odaklandın. Konuşmak için dokun.`);
  }

  /* ---------------- Konuşma balonu ---------------- */
  function say(html, acts = [], opts = {}) {
    clearTimeout(autoHide); stopBreath();
    bubble.innerHTML = `<button type="button" class="odi-x" data-o="close" aria-label="Kapat">×</button>
      <div class="odi-say">${html}</div>
      ${opts.input ? `<form class="odi-in"><input type="text" placeholder="${esc(opts.input)}" maxlength="400" autocomplete="off" enterkeyhint="send"><button type="submit" class="btn pri" aria-label="Gönder">↑</button></form>` : ''}
      ${acts.length ? `<div class="odi-acts">${acts.map(a => `<button type="button" class="${a.pri ? 'btn pri' : 'btn'}${a.dim ? ' dim' : ''}" data-o="${a.id}">${a.t}</button>`).join('')}</div>` : ''}`;
    bubble.hidden = false;
    requestAnimationFrame(() => bubble.classList.add('in'));
    if (opts.input) setTimeout(() => bubble.querySelector('.odi-in input')?.focus({ preventScroll: true }), 60);
    if (opts.auto) autoHide = setTimeout(close, opts.auto);
  }
  function sayMd(text, acts, opts) {
    say('<div class="odi-md"></div>', acts, opts);
    const el = bubble.querySelector('.odi-md');
    if (ON.mdInto) ON.mdInto(el, text); else el.textContent = text;
  }
  function close() {
    clearTimeout(autoHide); stopBreath();
    if (!bubble) return;
    bubble.classList.remove('in');
    setTimeout(() => { if (!bubble.classList.contains('in')) bubble.hidden = true; }, 200);
  }
  const isOpen = () => bubble && !bubble.hidden && bubble.classList.contains('in');

  function greeting() {
    const t = today(), g = goal(), s = streak(), h = new Date().getHours();
    const hi = h < 6 ? 'Gece kuşu musun? 🌙' : h < 12 ? 'Günaydın! ☀️' : h < 18 ? 'Selam! 👋' : 'İyi akşamlar! 🌆';
    if (t >= g) return `Bugünün hedefi tamam, <b>${fmtMin(t)}</b> çalıştın. Gurur duyabilirsin. İstersen tekrar yapalım ya da dinlen.`;
    if (t === 0) return `${hi} Bugün henüz başlamadık. Sadece bir tur yeter${s > 0 ? `, <b>🔥${s} günlük</b> serin devam eder` : ''}.`;
    return `${hi} Bugün <b>${fmtMin(t)}</b> çalıştın, hedefe <b>${fmtMin(g - t)}</b> kaldı.`;
  }
  function menuActs() {
    const k = hasKey();
    return [
      { id: 'quiz', t: '🧠 Bana soru sor' + (k ? '' : ' 🔑'), pri: k },
      ...(k ? [{ id: 'chat', t: '💬 Odi’ye yaz' }] : []),
      { id: 'start', t: '▶ 25 dk başlayalım', pri: !k },
      { id: 'breath', t: '🫁 1 dk nefes' },
      { id: 'tip', t: '💡 Taktik ver' },
      { id: 'hide', t: 'Gizle', dim: true }
    ];
  }
  function openMenu() {
    const ti = timerInfo();
    if (ti.focusing) {
      say(`Şşş… odaklanıyorsun 🤫 ${ti.left ? `<b>${ti.left} dk</b> kaldı. ` : ''}Bitince konuşuruz. Aklına takılan bir şey varsa kenara not al, sonra bakarız.`, [{ id: 'close', t: 'Tamam' }], { auto: 9000 });
      return;
    }
    if (ti.onBreak) {
      say(`Moladasın ☕ <b>${ti.left} dk</b> kaldı. Kalk, su iç, biraz esne. Ekrandan uzak durmak en iyisi.`, [{ id: 'breath', t: '🫁 1 dk nefes' }, { id: 'close', t: 'Tamam' }]);
      return;
    }
    say(greeting(), menuActs());
  }

  /* ---------------- Taktikler (çevrimdışı) ---------------- */
  const TIPS = [
    'Başlamak en zor kısmı. Sadece <b>5 dakika</b> dene; çoğu zaman devamı kendiliğinden gelir.',
    'Telefonu başka odaya koy, en azından ters çevir. Görmediğin şey seni çağırmaz.',
    'Büyük konuyu tek bir küçük göreve indir: “3. sayfadaki 2 örneği çöz” gibi.',
    'Aklına gelen alakasız şeyleri bir köşeye yaz, sonra bakarsın. Kafan boşalır.',
    'Bir konuyu birine anlatır gibi sesli tekrar et. Takıldığın yer, eksiğin olan yer.',
    'Masanda sadece o anki dersin kalsın. Gözün ne görürse aklın oraya gider.',
    'Molada ekrana bakma: su iç, pencereden dışarı bak, biraz yürü.',
    'Zor konuyu enerjinin en yüksek olduğu saate koy, kolay işleri yorgunken yap.',
    'Bitirdiğin her turu kutla. Beynin ödülü sever, bir sonraki tura daha kolay başlarsın.',
    'Kendine sorular sorarak çalış; okumak yerine hatırlamaya çalışmak çok daha kalıcıdır.'
  ];
  let tipIdx = Math.floor(Math.random() * TIPS.length);

  /* ---------------- Nefes ---------------- */
  function stopBreath() { clearInterval(breathTimer); breathTimer = 0; }
  function breath() {
    say(`<div class="odi-breath"><div class="orb"></div><div class="bt">Hazırlan…</div></div>`, [{ id: 'close', t: 'Bitir' }]);
    const orb = bubble.querySelector('.orb'), bt = bubble.querySelector('.bt');
    const steps = [['Nefes al', 'in'], ['Tut', 'in'], ['Yavaşça ver', 'out'], ['Bekle', 'out']];
    let i = 0, n = 0;
    const tick = () => {
      if (!bt.isConnected) return stopBreath();
      if (n >= 16) {
        stopBreath(); happyUntil = Date.now() + 60000; renderMood();
        say('Harika 💙 Zihnin biraz daha sakin. Hazırsan bir tur başlatalım mı?', [{ id: 'start', t: '▶ 25 dk başlayalım', pri: true }, { id: 'close', t: 'Sonra' }]);
        return;
      }
      const [label, cls] = steps[i % 4];
      bt.textContent = label; orb.className = 'orb ' + cls; i++; n++;
    };
    setTimeout(tick, 600);
    breathTimer = setInterval(tick, 4000);
  }

  /* ---------------- Yapay zekâ ---------------- */
  const PERSONA = `Bu konuşmada sen "Odi"sin: DEHB'li bir öğrencinin uygulamadaki küçük, sevecen çalışma robotu.
Türkçe, kısa ve sıcak yaz. Abartılı övgü, uzun giriş ve emoji yağmuru yok (en fazla 1 emoji).
Matematik varsa LaTeX kullan ($...$).`;
  function ctxLine() {
    const ti = timerInfo();
    return `Durum: bugün ${today()} dk odaklandı, günlük hedef ${goal()} dk, seri ${streak()} gün, saat ${new Date().toTimeString().slice(0, 5)}` +
      `${ti.onBreak ? ', şu an molada' : ''}, açık defter: "${ON.app?.nb?.title || '—'}".`;
  }
  async function ask(parts) {
    busy = true; renderMood();
    try { return (await ON.gemini(ON.settings, parts)).text; }
    finally { busy = false; renderMood(); }
  }
  function thinking(msg = 'Düşünüyorum…') { say(`<span class="odi-dots">${esc(msg)}</span>`); }
  function aiError(err) {
    say(`Hmm, bağlanamadım 😕<br><span class="hint small">${esc(err?.message || err)}</span>`, [{ id: 'menu', t: 'Geri' }, { id: 'close', t: 'Kapat' }]);
  }
  function needKey() {
    say('Sana nottan sorular sorabilmem için Ayarlar’a bir Gemini API anahtarı eklemen gerekiyor. Ücretsiz alınabiliyor ve sadece bu cihazda saklanıyor.',
      [{ id: 'settings', t: '🔑 Ayarları aç', pri: true }, { id: 'menu', t: 'Geri' }]);
  }

  async function quizStart(topic) {
    if (!hasKey()) return needKey();
    let img = null;
    if (!topic) {
      thinking('Sayfana bakıyorum…');
      try { img = await ON.app?.contextImage?.(); } catch { img = null; }
      if (!img) {
        say('Bu sayfa boş görünüyor. Hangi konudan sorayım?', [{ id: 'menu', t: 'Geri' }], { input: 'Örn. türev, hücre bölünmesi…' });
        quiz = { awaitingTopic: true };
        return;
      }
    }
    thinking('Bir soru hazırlıyorum…');
    const prompt = `${PERSONA}\n${ctxLine()}\n` + (img
      ? 'Bu not sayfasına bak ve öğrenciye sayfadaki içerikten TEK bir kısa soru sor (en fazla 2 cümle). Ezber değil anlamaya yönelik olsun, cevabı 1-2 cümlede verilebilsin. Sadece soruyu yaz, cevabı verme.'
      : `Konu: ${topic}\nBu konudan öğrenciye TEK bir kısa soru sor (en fazla 2 cümle). Anlamaya yönelik olsun, cevabı 1-2 cümlede verilebilsin. Sadece soruyu yaz.`);
    const parts = img ? [{ inline_data: { mime_type: img.mime, data: img.b64 } }, { text: prompt }] : [{ text: prompt }];
    try {
      const q = await ask(parts);
      quiz = { q, img, topic };
      sayMd(q, [{ id: 'reveal', t: 'Bilmiyorum, göster', dim: true }, { id: 'quiz', t: '↻ Başka soru' }], { input: 'Cevabını yaz…' });
    } catch (err) { aiError(err); }
  }
  async function quizAnswer(ans) {
    if (!quiz?.q) return;
    thinking('Cevabına bakıyorum…');
    const prompt = `${PERSONA}\nSoru: ${quiz.q}\nÖğrencinin cevabı: ${ans || '(bilmiyorum dedi)'}\n` +
      (ans ? 'Cevabı nazikçe değerlendir. Doğruysa kısaca tebrik et ve bir cümleyle pekiştir. Eksik ya da yanlışsa suçlamadan, doğrusunu 2-3 kısa cümleyle açıkla. En fazla 70 kelime.'
           : 'Doğru cevabı 2-3 kısa, anlaşılır cümleyle açıkla ve bilmemenin sorun olmadığını tek cümleyle söyle. En fazla 70 kelime.');
    const parts = quiz.img ? [{ inline_data: { mime_type: quiz.img.mime, data: quiz.img.b64 } }, { text: prompt }] : [{ text: prompt }];
    try {
      const r = await ask(parts);
      if (ans) { happyUntil = Date.now() + 45000; renderMood(); }
      const again = quiz.topic;
      quiz = { img: quiz.img, topic: again };
      sayMd(r, [{ id: 'quiz-again', t: '🧠 Bir soru daha', pri: true }, { id: 'close', t: 'Yeter, teşekkürler' }]);
    } catch (err) { aiError(err); }
  }

  async function chatSend(msg) {
    chat.push({ who: 'Öğrenci', t: msg });
    thinking();
    const hist = chat.slice(-8).map(m => `${m.who}: ${m.t}`).join('\n');
    const prompt = `${PERSONA}\n${ctxLine()}\nKurallar: En fazla 70 kelime. Ders sorusuysa açık ve adım adım anlat. Motivasyonu düşükse yargılama; anlayışla karşıla ve küçük, somut bir sonraki adım öner (ör. 10 dk'lık bir tur). Uygulamada sayaç, odak müziği ve not defteri var; uygunsa bunları öner.\n\nKonuşma:\n${hist}\nOdi:`;
    try {
      const r = await ask([{ text: prompt }]);
      chat.push({ who: 'Odi', t: r });
      sayMd(r, [{ id: 'menu', t: 'Menü', dim: true }], { input: 'Odi’ye yaz…' });
    } catch (err) { chat.pop(); aiError(err); }
  }

  /* ---------------- Eylemler ---------------- */
  function act(id) {
    lastAct = Date.now();
    switch (id) {
      case 'close': close(); break;
      case 'menu': openMenu(); break;
      case 'start': close(); ON.timer?.start?.(25); break;
      case 'breath': breath(); break;
      case 'tip': tipIdx = (tipIdx + 1) % TIPS.length; say('💡 ' + TIPS[tipIdx], [{ id: 'tip', t: 'Bir tane daha' }, { id: 'start', t: '▶ Deneyelim', pri: true }]); break;
      case 'quiz': quizStart(); break;
      case 'quiz-again': quizStart(quiz?.img ? null : quiz?.topic); break;
      case 'reveal': quizAnswer(''); break;
      case 'chat':
        if (!hasKey()) return needKey();
        say(chat.length ? 'Kaldığımız yerden devam edelim. Ne düşünüyorsun?' : 'Bir ders sorusu sorabilir ya da nasıl hissettiğini anlatabilirsin. Dinliyorum 🙂', [{ id: 'menu', t: 'Geri', dim: true }], { input: 'Odi’ye yaz…' });
        break;
      case 'settings': close(); ON.app?.openSettings?.(); break;
      case 'hide': setHidden(true); ON.app?.toast?.('Odi gizlendi. Üstteki hedef halkasından geri getirebilirsin.'); break;
    }
  }
  function submit(text) {
    text = text.trim();
    if (!text) return;
    if (quiz?.awaitingTopic) { quiz = null; quizStart(text); return; }
    if (quiz?.q) { quizAnswer(text); return; }
    chatSend(text);
  }

  /* ---------------- Kurulum ---------------- */
  function setHidden(h) {
    try { h ? localStorage.setItem(HIDE_KEY, '1') : localStorage.removeItem(HIDE_KEY); } catch {}
    close();
    if (root) root.hidden = h;
  }
  const isHidden = () => { try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } };

  function nudge() {
    // Günde en fazla bir kez, odak dışında, kısa ve kendiliğinden kapanan bir hatırlatma
    if (isHidden() || isOpen() || timerInfo().focusing || timerInfo().onBreak) return;
    let last = ''; try { last = localStorage.getItem(NUDGE_KEY) || ''; } catch {}
    if (last === dayKey()) return;
    const s = streak(), t = today();
    let msg = '';
    if (t === 0 && s > 0) msg = `🔥 ${s} günlük serin var! Bugün tek bir tur atarsan devam eder.`;
    else if (t === 0) msg = 'Merhaba, ben Odi 👋 Çalışırken yanındayım. Bir şeye ihtiyacın olursa bana dokun.';
    if (!msg) return;
    try { localStorage.setItem(NUDGE_KEY, dayKey()); } catch {}
    say(msg, [{ id: 'start', t: '▶ 25 dk başlayalım', pri: true }, { id: 'close', t: 'Sonra' }], { auto: 12000 });
  }

  function build() {
    if ($('odi')) return;
    root = document.createElement('div');
    root.id = 'odi'; root.className = 'odi'; root.dataset.ui = '';
    root.innerHTML = `<div class="odi-bubble" role="dialog" aria-label="Odi" hidden></div><button type="button" class="odi-bot"></button>`;
    document.body.appendChild(root);
    bot = root.querySelector('.odi-bot'); bubble = root.querySelector('.odi-bubble');
    root.hidden = isHidden();
    root.addEventListener('pointerdown', e => e.stopPropagation());
    bot.addEventListener('click', e => { e.stopPropagation(); lastAct = Date.now(); if (isOpen()) close(); else openMenu(); renderMood(); });
    bubble.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-o]'); if (b) act(b.dataset.o); });
    bubble.addEventListener('submit', e => { e.preventDefault(); const i = bubble.querySelector('.odi-in input'); if (i) submit(i.value); });
    bubble.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    document.addEventListener('pointerdown', e => { lastAct = Date.now(); if (isOpen() && !root.contains(e.target) && !breathTimer && !busy) close(); }, true);
    document.addEventListener('keydown', () => { lastAct = Date.now(); }, true);
    renderMood();
    setInterval(renderMood, 15000);
    setTimeout(nudge, 5000);
  }

  ON.odi = { open: openMenu, close, show: () => setHidden(false), hide: () => setHidden(true), hidden: isHidden };

  function init() {
    build();
    const onStart = () => { quiz = null; close(); lastAct = Date.now(); setTimeout(renderMood, 50); };
    const onDone = d => { lastAct = Date.now(); if (!d?.break) happyUntil = Date.now() + 90000; setTimeout(renderMood, 100); };
    if (ON.bus) { ON.bus.on('on-timer-start', onStart); ON.bus.on('on-timer-done', onDone); }
    else { window.addEventListener('on-timer-start', onStart); window.addEventListener('on-timer-done', e => onDone(e.detail)); }
  }
  if (ON.registerModule) ON.registerModule({ id: 'odi', init });
  else document.addEventListener('DOMContentLoaded', init);
})();
