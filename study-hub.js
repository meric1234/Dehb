/* Odak Not — study-hub.js  (Çalışma Merkezi)
   Sekmeler: Bugün (tek görev, plan, dikkat çöplüğü) · Hesap (hesap makinesi, birim, formül defteri)
             · Ders notu (YouTube / PDF / metin → not) · Tekrar (aralıklı tekrar kartları)
   Veriler yalnızca bu cihazda (localStorage) saklanır. */
'use strict';
(() => {
  const ON = window.ON || (window.ON = {});
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (ON.uid ? ON.uid() : Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
  const icon = n => (ON.icon ? ON.icon(n) : '');
  const toast = (m, ms) => (ON.app && ON.app.toast ? ON.app.toast(m, ms) : console.log(m));

  /* ================= Tarih yardımcıları ================= */
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const fmtDay = s => parse(s).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });

  /* ================= Veri ================= */
  const KEY = 'hub-v1';
  const SEED = [
    ['Ohm yasası', 'V = I R'], ['Elektriksel güç', 'P = VI = I^2 R = \\frac{V^2}{R}'],
    ['Gerilim bölücü', 'V_{out} = V_{in}\\,\\frac{R_2}{R_1 + R_2}'], ['Paralel direnç', '\\frac{1}{R_{eş}} = \\frac{1}{R_1} + \\frac{1}{R_2}'],
    ['RC zaman sabiti', '\\tau = RC,\\quad v_C(t) = V_0\\,e^{-t/\\tau}'], ['Kapasitör akımı', 'i = C\\,\\frac{dv}{dt}'],
    ['Endüktör gerilimi', 'v = L\\,\\frac{di}{dt}'], ['Reaktanslar', 'X_L = \\omega L,\\quad X_C = \\frac{1}{\\omega C}'],
    ['Rezonans frekansı', 'f_0 = \\frac{1}{2\\pi\\sqrt{LC}}'], ['AC gerçek güç', 'P = V_{rms}\\,I_{rms}\\cos\\varphi'],
    ['Desibel (gerilim)', 'dB = 20\\log_{10}\\frac{V_2}{V_1}'], ['Çarpım türevi', '(uv)\' = u\'v + uv\''],
    ['Zincir kuralı', '\\frac{d}{dx} f(g(x)) = f\'(g(x))\\, g\'(x)'], ['Sabit ivmeli hareket', 'x = x_0 + v_0 t + \\tfrac{1}{2} a t^2'],
    ['İdeal gaz', 'PV = nRT']
  ];
  const defaults = () => ({
    task: null, done: {}, plans: [], park: [], formulas: SEED.map(([title, latex]) => ({ id: uid(), title, latex, seed: true })),
    cards: [], tab: 'today', calcHist: [], deg: true, ans: 0
  });
  let S = defaults();
  try { const raw = localStorage.getItem(KEY); if (raw) S = Object.assign(defaults(), JSON.parse(raw)); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Kaydedilemedi (depolama dolu olabilir)'); } };

  /* ================= Odak sayacı (kendi mini sayacı) ================= */
  const T = { mode: 'work', len: 25 * 60, left: 25 * 60, end: 0, running: false, iv: 0 };
  const mmss = s => `${pad(Math.floor(Math.max(0, s) / 60))}:${pad(Math.max(0, s) % 60)}`;
  function beep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = new AC(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 660; g.gain.value = 0.08; o.connect(g); g.connect(c.destination); o.start();
      setTimeout(() => { o.stop(); c.close(); }, 350);
    } catch {}
  }
  function tick() {
    if (!T.running) return;
    T.left = Math.max(0, Math.round((T.end - Date.now()) / 1000));
    if (T.left <= 0) {
      T.running = false; clearInterval(T.iv);
      beep();
      window.dispatchEvent(new CustomEvent('on-timer-done'));
      if (T.mode === 'work') { toast('Süre doldu — 5 dk mola 🌿', 4000); T.mode = 'break'; T.len = T.left = 5 * 60; }
      else { toast('Mola bitti — hazır olunca devam', 4000); T.mode = 'work'; T.len = T.left = 25 * 60; }
    }
    updateBadge(); const el = $('hubTimer'); if (el) el.textContent = mmss(T.left);
    if (!T.running && S.tab === 'today' && $('hubDlg')?.classList.contains('on')) render();
  }
  function timerToggle() {
    if (T.running) { T.running = false; clearInterval(T.iv); }
    else { T.running = true; T.end = Date.now() + T.left * 1000; clearInterval(T.iv); T.iv = setInterval(tick, 500); if (T.mode === 'work') window.dispatchEvent(new CustomEvent('on-timer-start')); }
    updateBadge();
  }
  function timerReset() { T.running = false; clearInterval(T.iv); T.mode = 'work'; T.len = T.left = 25 * 60; updateBadge(); }

  /* ================= Yardımcı hesaplar ================= */
  const dueCards = () => S.cards.filter(c => c.due <= today());
  const todayTasks = () => { const t = today(); const out = []; S.plans.forEach(p => p.tasks.forEach(k => { if (!k.done && k.date <= t) out.push({ plan: p, task: k }); })); return out; };
  function streak() {
    let n = 0, d = today();
    if (!S.done[d]) d = addDays(d, -1);
    while (S.done[d]) { n++; d = addDays(d, -1); }
    return n;
  }
  const countDone = () => { const d = today(); S.done[d] = (S.done[d] || 0) + 1; };

  function updateBadge() {
    const b = $('hubBadge'); if (!b) return;
    if (T.running) { b.textContent = mmss(T.left); b.hidden = false; return; }
    const n = dueCards().length + todayTasks().length;
    b.textContent = n > 99 ? '99+' : String(n); b.hidden = n === 0;
  }

  /* ================= Hesap makinesi (güvenli ayrıştırıcı) ================= */
  const SI = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12 };
  const ENGP = { '-12': 'p', '-9': 'n', '-6': 'µ', '-3': 'm', 0: '', 3: 'k', 6: 'M', 9: 'G', 12: 'T' };
  const gammaFact = n => { if (n < 0 || n !== Math.floor(n) || n > 170) throw new Error('Faktöriyel için 0–170 tam sayı gerekir'); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  const FUN = {
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    min: Math.min, max: Math.max, pow: Math.pow, hypot: Math.hypot, fact: gammaFact,
    root: (x, n) => Math.pow(x, 1 / n), db: x => 20 * Math.log10(x), db10: x => 10 * Math.log10(x),
    idb: x => Math.pow(10, x / 20), par: (...a) => 1 / a.reduce((s, v) => s + 1 / v, 0)
  };
  const TRIG = { sin: Math.sin, cos: Math.cos, tan: Math.tan };
  const ATRIG = { asin: Math.asin, acos: Math.acos, atan: Math.atan };

  function calc(src, ctx) {
    const s = String(src).replace(/\s+/g, '').replace(/×/g, '*').replace(/[÷:]/g, '/').replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/[−–]/g, '-').replace(/,/g, ';');
    let i = 0;
    const peek = () => s[i];
    const fail = m => { throw new Error(m); };
    const CONST = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, ans: ctx.ans || 0 };

    function number() {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
      if (!m) fail('Sayı bekleniyordu');
      i += m[0].length; let v = parseFloat(m[0]);
      const c = s[i];
      if (c && SI[c] && !/[A-Za-z]/.test(s[i + 1] || '')) { v *= SI[c]; i++; }
      return v;
    }
    function args() {
      const out = [];
      if (peek() === ')') { i++; return out; }
      for (;;) { out.push(expr()); if (peek() === ';') { i++; continue; } if (peek() === ')') { i++; break; } fail('Parantez kapatılmadı'); }
      return out;
    }
    function applyFn(name, a) {
      if (TRIG[name]) return TRIG[name](ctx.deg ? a[0] * Math.PI / 180 : a[0]);
      if (ATRIG[name]) { const r = ATRIG[name](a[0]); return ctx.deg ? r * 180 / Math.PI : r; }
      if (FUN[name]) return FUN[name](...a);
      fail(`Bilinmeyen fonksiyon: ${name}`);
    }
    function primary() {
      const c = peek();
      if (c === undefined) fail('İfade eksik');
      if (c === '(') { i++; const v = expr(); if (peek() !== ')') fail('Parantez kapatılmadı'); i++; return v; }
      if (/[\d.]/.test(c)) return number();
      const m = /^[a-zA-Z_]+/.exec(s.slice(i));
      if (!m) fail(`Beklenmeyen karakter: ${c}`);
      const name = m[0].toLowerCase(); i += m[0].length;
      if (peek() === '(') { i++; return applyFn(name, args()); }
      if (name in CONST) return CONST[name];
      if (TRIG[name] || ATRIG[name] || FUN[name]) return applyFn(name, [unary()]);
      fail(`Bilinmeyen: ${m[0]}`);
    }
    function postfix() {
      let v = primary();
      for (;;) {
        if (peek() === '!') { i++; v = gammaFact(v); }
        else if (peek() === '%') { i++; v /= 100; }
        else break;
      }
      return v;
    }
    function power() { const b = postfix(); if (peek() === '^') { i++; return Math.pow(b, unary()); } return b; }
    function unary() { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return power(); }
    function term() {
      let v = unary();
      for (;;) {
        const c = peek();
        if (c === '*') { i++; v *= unary(); }
        else if (c === '/') { i++; v /= unary(); }
        else if (c === '(' || (c && /[a-zA-Z]/.test(c))) { v *= power(); } // 2(3+1), 2pi
        else break;
      }
      return v;
    }
    function expr() {
      let v = term();
      for (;;) { const c = peek(); if (c === '+') { i++; v += term(); } else if (c === '-') { i++; v -= term(); } else break; }
      return v;
    }
    const v = expr();
    if (i < s.length) fail(`Beklenmeyen karakter: ${s[i]}`);
    return v;
  }
  const fmtNum = v => {
    if (!isFinite(v)) return 'Tanımsız';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e12 || a < 1e-6) return v.toExponential(6).replace(/\.?0+e/, 'e');
    return String(+v.toPrecision(10));
  };
  const fmtEng = v => {
    if (!isFinite(v) || v === 0) return '';
    const e = Math.max(-12, Math.min(12, Math.floor(Math.log10(Math.abs(v)) / 3) * 3));
    const r = +(v / Math.pow(10, e)).toPrecision(6) + ENGP[e];
    return r === fmtNum(v) ? '' : r;
  };
  ON.calc = calc;

  /* ================= Birim dönüştürücü ================= */
  const UNITS = {
    'Uzunluk': { mm: 1e-3, cm: 1e-2, m: 1, km: 1e3, mil: 2.54e-5, 'inç': 0.0254, ft: 0.3048, mi: 1609.344 },
    'Kütle': { mg: 1e-6, g: 1e-3, kg: 1, lb: 0.45359237, oz: 0.028349523 },
    'Süre': { ms: 1e-3, sn: 1, dk: 60, sa: 3600, 'gün': 86400 },
    'Frekans': { Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9, 'rad/s': 1 / (2 * Math.PI) },
    'Güç': { mW: 1e-3, W: 1, kW: 1e3, hp: 745.699872 },
    'Enerji': { J: 1, kJ: 1e3, cal: 4.184, kcal: 4184, Wh: 3600, kWh: 3.6e6, eV: 1.602176634e-19 },
    'Basınç': { Pa: 1, kPa: 1e3, bar: 1e5, atm: 101325, mmHg: 133.322, psi: 6894.757 },
    'Hız': { 'm/s': 1, 'km/sa': 1 / 3.6, mph: 0.44704, knot: 0.514444 },
    'Açı': { rad: 1, 'derece': Math.PI / 180, grad: Math.PI / 200 },
    'Sıcaklık': { '°C': 1, K: 1, '°F': 1 }
  };
  const toK = (v, u) => (u === '°C' ? v + 273.15 : u === '°F' ? (v - 32) * 5 / 9 + 273.15 : v);
  const fromK = (k, u) => (u === '°C' ? k - 273.15 : u === '°F' ? (k - 273.15) * 9 / 5 + 32 : k);
  function convert(cat, v, from, to) {
    if (cat === 'Sıcaklık') return fromK(toK(v, from), to);
    return v * UNITS[cat][from] / UNITS[cat][to];
  }
  ON.convertUnit = convert;
  const U = { cat: 'Uzunluk', from: 'm', to: 'cm', val: '1' };

  /* ================= Aralıklı tekrar (SM-2 sadeleştirilmiş) ================= */
  function rate(card, q) { // q: 0 tekrar, 1 zor, 2 iyi, 3 kolay
    if (q === 0) { card.reps = 0; card.interval = 0; card.ease = Math.max(1.3, card.ease - 0.2); card.due = today(); return; }
    const r = card.reps;
    if (q === 1) { card.interval = Math.max(1, Math.round((card.interval || 1) * 1.2)); card.ease = Math.max(1.3, card.ease - 0.15); }
    else if (q === 2) card.interval = r === 0 ? 1 : r === 1 ? 3 : Math.round(card.interval * card.ease);
    else { card.interval = r === 0 ? 3 : r === 1 ? 6 : Math.round(card.interval * card.ease * 1.3); card.ease += 0.15; }
    card.reps = r + 1; card.due = addDays(today(), Math.max(1, card.interval));
  }
  ON.srRate = rate;
  const newCard = (q, a, src) => ({ id: uid(), q, a, ease: 2.5, interval: 0, reps: 0, due: today(), src: src || '' });
  const R = { queue: null, shown: false };

  /* ================= Çalışma planı ================= */
  function makePlan(course, exam, topicsText) {
    const topics = topicsText.split('\n').map(t => t.replace(/^[\s\-*•\d.)]+/, '').trim()).filter(Boolean);
    if (!course.trim() || !topics.length) throw new Error('Ders adı ve en az bir konu gerekli');
    const t0 = today();
    const left = exam ? diffDays(t0, exam) : topics.length;
    if (exam && left < 0) throw new Error('Sınav tarihi geçmişte');
    const reviewDays = left >= 6 ? 2 : left >= 3 ? 1 : 0;
    const studyDays = Math.max(1, Math.min(60, left - reviewDays)) || 1;
    const per = Math.ceil(topics.length / studyDays);
    const tasks = [];
    topics.forEach((t, idx) => { tasks.push({ id: uid(), date: addDays(t0, Math.min(studyDays - 1, Math.floor(idx / per))), text: `${course}: ${t}`, done: false }); });
    const rs = Math.min(studyDays, Math.floor((topics.length - 1) / per) + 1);
    if (reviewDays >= 1) tasks.push({ id: uid(), date: addDays(t0, rs), text: `${course}: tekrar — işaretlediklerini ve yanlışları gözden geçir`, done: false });
    if (reviewDays >= 2) tasks.push({ id: uid(), date: addDays(t0, rs + 1), text: `${course}: deneme sorusu çöz`, done: false });
    return { id: uid(), course: course.trim(), exam: exam || '', created: t0, tasks };
  }
  ON.makeStudyPlan = makePlan;

  /* ================= Gemini ile not çıkarma ================= */
  const LEVELS = {
    kisa: 'KISA ÖZET: en fazla 12 madde. Her maddede tek fikir.',
    detay: 'DETAYLI DERS NOTU: konu başlıkları, açıklamalar, örnekler ve her bölümün sonunda tek cümlelik "Özet" satırı.',
    formul: 'FORMÜL SAYFASI: yalnızca formüller, tanımlar ve hangi durumda kullanıldığı; kısa ve tablo benzeri.'
  };
  const notePrompt = level => `Bir mühendislik öğrencisi için Türkçe ders notu hazırla. Format: ${LEVELS[level] || LEVELS.detay}
Kurallar: DEHB dostu yaz — kısa başlıklar (###), kısa paragraflar, madde işaretleri, gerektiğinde **kalın** anahtar kelimeler. İngilizce terimleri parantez içinde koru. Tüm matematiği LaTeX ile ve $...$ içinde yaz; \\sqrt{...}, \\frac{...}{...} gibi süslü parantezleri eksiksiz kullan. Sohbet cümlesi, giriş veya kapanış ekleme; yalnızca notu ver.`;
  const N = { src: 'yt', level: 'detay', url: '', text: '', file: null, out: '', busy: false, err: '' };

  const toB64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('Dosya okunamadı')); r.readAsDataURL(file); });
  async function extractNotes() {
    if (!ON.gemini) throw new Error('Yapay zekâ modülü yüklenmedi');
    if (!(ON.settings && ON.settings.key) && !($('keyIn') && $('keyIn').value.trim())) throw new Error('Önce Ayarlar’dan Gemini API anahtarını gir');
    const parts = [];
    if (N.src === 'yt') {
      if (!/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(N.url.trim())) throw new Error('Geçerli bir YouTube bağlantısı gir');
      parts.push({ fileData: { fileUri: N.url.trim() } });
    } else if (N.src === 'pdf') {
      if (!N.file) throw new Error('Bir PDF seç');
      if (N.file.size > 18 * 1024 * 1024) throw new Error('PDF 18 MB’tan büyük; bölerek dene');
      parts.push({ inlineData: { mimeType: 'application/pdf', data: await toB64(N.file) } });
    } else {
      if (N.text.trim().length < 40) throw new Error('Metin çok kısa');
      parts.push({ text: 'KAYNAK METİN:\n' + N.text.trim().slice(0, 120000) });
    }
    parts.push({ text: notePrompt(N.level) });
    const res = await ON.gemini(ON.settings, parts);
    return res.text;
  }
  async function makeCardsFromText(text) {
    const prompt = `Aşağıdaki ders notundan en fazla 12 çalışma kartı üret. YALNIZCA geçerli bir JSON dizisi döndür: [{"q":"soru","a":"kısa cevap"}]. Matematik varsa $...$ içinde LaTeX kullan. Başka hiçbir şey yazma.\n\nNOT:\n${text.slice(0, 40000)}`;
    const res = await ON.gemini(ON.settings, [{ text: prompt }]);
    const m = /\[[\s\S]*\]/.exec(res.text.replace(/```json|```/g, ''));
    if (!m) throw new Error('Kartlar okunamadı, tekrar dene');
    const arr = JSON.parse(m[0]);
    return arr.filter(x => x && x.q && x.a).map(x => newCard(String(x.q), String(x.a), 'Ders notu'));
  }

  /* ================= Stil ================= */
  const style = document.createElement('style');
  style.textContent = `
  #hubDlg .hub { width: min(760px, 100%); gap: 12px; }
  .hub-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .hub-tabs button { padding: 9px 14px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text-2); font-size: 14px; min-height: 40px; }
  .hub-tabs button.on { background: var(--accent); color: #fff; border-color: transparent; }
  .hub-sec { background: var(--surface-2); border: 1px solid var(--border); border-radius: 14px; padding: 14px; display: grid; gap: 10px; }
  .hub-sec h3 { margin: 0; font-size: 14px; font-weight: 600; color: var(--text-2); }
  .hub-big { font-size: 22px; font-weight: 600; line-height: 1.3; }
  .hub-time { font-size: 44px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: 1px; }
  .hub input[type=text], .hub input[type=date], .hub textarea, .hub select { width: 100%; background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; font: inherit; min-height: 42px; }
  .hub textarea { min-height: 84px; resize: vertical; }
  .hub-list { display: grid; gap: 6px; }
  .hub-item { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 10px; background: var(--bg); border: 1px solid var(--border); }
  .hub-item .grow { min-width: 0; overflow-wrap: anywhere; }
  .hub-item small { color: var(--text-2); display: block; }
  .hub-item.done { opacity: .5; text-decoration: line-through; }
  .hub-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .hub-res { font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums; word-break: break-all; }
  .hub-res small { display: block; font-size: 14px; color: var(--text-2); font-weight: 400; }
  .hub-chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .hub-chips button { padding: 6px 10px; border-radius: 8px; background: var(--bg); border: 1px solid var(--border); color: var(--text); min-height: 36px; }
  .hub-err { color: #f87171; font-size: 13.5px; }
  .hub-note { max-height: 40vh; overflow: auto; padding: 10px 14px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg); line-height: 1.6; user-select: text; -webkit-user-select: text; }
  .hub-flip { min-height: 140px; display: grid; place-items: center; text-align: center; padding: 16px; background: var(--bg); border: 1px solid var(--border); border-radius: 14px; font-size: 18px; line-height: 1.5; }
  .hub-rate { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .hub-foot { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; border-top: 1px solid var(--border); padding-top: 10px; }
  .hub-foot .btn { font-size: 13px; }
  #hubBtn { position: relative; }
  #hubBadge { position: absolute; top: 2px; right: 0; min-width: 18px; padding: 0 4px; height: 18px; border-radius: 9px; background: var(--accent); color: #fff; font-size: 11px; line-height: 18px; text-align: center; font-weight: 600; pointer-events: none; }
  details.hub-sec > summary { cursor: pointer; font-weight: 600; color: var(--text-2); font-size: 14px; list-style: none; min-height: 28px; }
  @media (max-width: 560px) { .hub-grid2 { grid-template-columns: 1fr; } .hub-time { font-size: 36px; } }
  `;
  document.head.appendChild(style);

  /* ================= Pencere iskeleti ================= */
  const dlg = document.createElement('div');
  dlg.className = 'modal'; dlg.id = 'hubDlg'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'hubT');
  dlg.innerHTML = `<div class="card wide hub">
    <div class="row"><h2 id="hubT">Çalışma Merkezi</h2><span class="grow"></span><button class="ico" data-close title="Kapat" aria-label="Kapat">${icon('close')}</button></div>
    <nav class="hub-tabs" role="tablist">
      <button role="tab" data-tab="today">Bugün</button><button role="tab" data-tab="calc">Hesap</button>
      <button role="tab" data-tab="notes">Ders notu</button><button role="tab" data-tab="review">Tekrar</button>
    </nav>
    <div id="hubPane"></div>
    <div class="hub-foot"><button class="btn" data-act="backup">Yedek indir</button><button class="btn" data-act="restore">Yedek yükle</button><input type="file" id="hubRestore" accept="application/json" hidden></div>
  </div>`;
  document.body.appendChild(dlg);

  const btn = document.createElement('button');
  btn.className = 'ico'; btn.id = 'hubBtn'; btn.title = 'Çalışma Merkezi: görev, plan, hesap, ders notu, tekrar'; btn.setAttribute('aria-label', 'Çalışma Merkezi');
  btn.innerHTML = `${icon('target')}<b id="hubBadge" hidden></b>`;
  const anchor = $('mp3Btn') || $('timerBtn');
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor); else document.body.appendChild(btn);

  const open = (tab) => { if (tab) S.tab = tab; R.queue = null; R.shown = false; dlg.classList.add('on'); render(); };
  const close = () => dlg.classList.remove('on');
  window.addEventListener('on-music-change', () => {
    if (!dlg.classList.contains('on') || S.tab !== 'today') return;
    const a = document.activeElement;
    if (a && dlg.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    render();
  });
  ON.openHub = open;
  btn.addEventListener('click', e => { e.stopPropagation(); open(); });
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dlg.classList.contains('on')) close(); });

  /* ================= Sekmeler ================= */
  const pane = () => $('hubPane');

  function viewToday() {
    const t = today(), dn = S.done[t] || 0, st = streak();
    const tasks = todayTasks();
    const overdue = tasks.filter(x => x.task.date < t), now = tasks.filter(x => x.task.date === t);
    const focus = S.task
      ? `<div class="hub-big">${esc(S.task)}</div>
         <div class="row"><span class="hub-time" id="hubTimer">${mmss(T.left)}</span><span class="grow"></span><small class="hint">${T.mode === 'work' ? 'Odak' : 'Mola'}</small></div>
         <div class="row wrap"><button class="btn pri" data-act="tg">${T.running ? 'Duraklat' : 'Başlat'}</button><button class="btn" data-act="tr">Sıfırla</button><span class="grow"></span><button class="btn" data-act="finish">✓ Bitti</button><button class="btn ghost" data-act="dropTask">Vazgeç</button></div>`
      : `<div class="row"><input type="text" id="hubTaskIn" placeholder="Şimdi tek bir şey: örn. Calculus 4.5 örnekleri" autocomplete="off"><button class="btn pri" data-act="setTask">Başla</button></div>`;
    const M = window.ON && window.ON.music, cur = M ? M.current() : null;
    const sound = M ? `<div class="row wrap" style="margin-top:8px"><small class="hint">Odak sesi</small>${[['off', '🔇'], ['brown', '🧠 Brown'], ['rain', '🌧️ Yağmur'], ['lofi', '🎧 Lo-Fi']].map(([k, l]) => `<button class="btn${(k === 'off' ? !cur : cur === k) ? ' pri' : ''}" data-act="snd" data-k="${k}">${l}</button>`).join('')}<button class="btn ghost" data-act="sndMore">Tüm sesler</button></div>` : '';
    const item = ({ plan, task }) => `<div class="hub-item"><input type="checkbox" data-act="chk" data-p="${plan.id}" data-k="${task.id}" aria-label="Tamamla"><div class="grow">${esc(task.text)}<small>${task.date < t ? 'Geciken · ' : ''}${fmtDay(task.date)}</small></div><button class="btn" data-act="focusTask" data-p="${plan.id}" data-k="${task.id}">Odağa al</button></div>`;
    return `
    <div class="hub-sec"><h3>Şu an tek görev</h3>${focus}${sound}
      <small class="hint">🔥 ${st} gün seri · bugün ${dn} görev tamamlandı</small></div>
    <div class="hub-sec"><h3>Bugünün planı</h3>
      <div class="hub-list">${now.length ? now.map(item).join('') : '<small class="hint">Bugün için planlı görev yok.</small>'}</div>
      ${overdue.length ? `<details><summary>Geciken ${overdue.length} görev (sorun değil, kaldığın yerden devam)</summary><div class="hub-list" style="margin-top:8px">${overdue.map(item).join('')}</div><div class="row" style="margin-top:8px"><button class="btn" data-act="shift">Hepsini bugüne taşı</button></div></details>` : ''}
    </div>
    <details class="hub-sec"><summary>＋ Yeni çalışma planı</summary>
      <div class="hub-grid2"><input type="text" id="plCourse" placeholder="Ders (örn. Devre Analizi)"><input type="date" id="plExam" min="${t}"></div>
      <textarea id="plTopics" placeholder="Konular, her satıra bir tane&#10;Ohm ve Kirchhoff&#10;Thevenin / Norton&#10;RC ve RL devreleri"></textarea>
      <div class="row"><button class="btn pri" data-act="makePlan">Planı oluştur</button><small class="hint">Sınava kalan güne eşit bölünür, son günler tekrara ayrılır.</small></div>
      ${S.plans.length ? `<div class="hub-list">${S.plans.map(p => { const d = p.tasks.filter(k => k.done).length; return `<div class="hub-item"><div class="grow">${esc(p.course)}<small>${d}/${p.tasks.length} görev${p.exam ? ' · sınav ' + fmtDay(p.exam) : ''}</small></div><button class="ico" data-act="delPlan" data-p="${p.id}" title="Planı sil" aria-label="Planı sil">${icon('trash')}</button></div>`; }).join('')}</div>` : ''}
    </details>
    <div class="hub-sec"><h3>Dikkat çöplüğü — aklına gelen her şeyi buraya at, sonra bak</h3>
      <div class="row"><input type="text" id="parkIn" placeholder="Örn. yarın hocaya mail at" autocomplete="off"><button class="btn" data-act="park">Ekle</button></div>
      <div class="hub-list">${S.park.map(p => `<div class="hub-item"><div class="grow">${esc(p.text)}</div><button class="ico" data-act="parkCard" data-id="${p.id}" title="Tuvale sabitle" aria-label="Tuvale sabitle">${icon('pin')}</button><button class="ico" data-act="parkDel" data-id="${p.id}" title="Sil" aria-label="Sil">${icon('trash')}</button></div>`).join('')}</div>
    </div>`;
  }

  function viewCalc() {
    const cats = Object.keys(UNITS), us = Object.keys(UNITS[U.cat]);
    const opts = (arr, sel) => arr.map(x => `<option${x === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
    return `
    <div class="hub-sec"><h3>Hesap makinesi <button class="btn" data-act="deg" style="margin-left:8px">${S.deg ? 'DERECE' : 'RADYAN'}</button></h3>
      <input type="text" id="calcIn" placeholder="örn. 4.7k*2.2u  ·  par(1k;2k)  ·  sin(30)  ·  20*log(5)" autocomplete="off" spellcheck="false" inputmode="text">
      <div class="hub-res" id="calcOut">&nbsp;</div>
      <div class="hub-chips">${['π', 'ans', '^', '(', ')', 'sqrt(', 'sin(', 'cos(', 'ln(', 'log(', 'par(', 'db(', 'k', 'u', 'n', 'p', 'M'].map(c => `<button data-ins="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <small class="hint">Ondalık için nokta kullan. Ek: 1k=1000, 10u=10⁻⁵, 4n7 değil 4.7n yaz. Argümanları ; veya , ile ayır.</small>
      <div class="hub-list" id="calcHist">${S.calcHist.slice(0, 6).map(h => `<button class="hub-item" data-hist="${esc(h.e)}"><div class="grow">${esc(h.e)}<small>= ${esc(h.r)}</small></div></button>`).join('')}</div>
    </div>
    <div class="hub-sec"><h3>Birim dönüştürücü</h3>
      <div class="hub-grid2"><select id="uCat">${opts(cats, U.cat)}</select><input type="text" id="uVal" value="${esc(U.val)}" inputmode="decimal"></div>
      <div class="hub-grid2"><select id="uFrom">${opts(us, U.from)}</select><select id="uTo">${opts(us, U.to)}</select></div>
      <div class="hub-res" id="uOut">&nbsp;</div>
    </div>
    <div class="hub-sec"><h3>Formül defteri</h3>
      <input type="text" id="fSearch" placeholder="Formül ara…" autocomplete="off">
      <div class="hub-list" id="fList"></div>
      <details><summary>＋ Formül ekle</summary>
        <div class="hub-list" style="margin-top:8px"><input type="text" id="fTitle" placeholder="Başlık (örn. Thevenin gerilimi)"><input type="text" id="fLatex" placeholder="LaTeX (örn. V_{th} = V_{oc})" spellcheck="false"><div class="row"><button class="btn pri" data-act="addF">Kaydet</button></div></div>
      </details>
    </div>`;
  }

  function viewNotes() {
    const tab = (id, label) => `<button data-nsrc="${id}" class="btn${N.src === id ? ' pri' : ''}">${label}</button>`;
    const input = N.src === 'yt'
      ? `<input type="text" id="nUrl" value="${esc(N.url)}" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off" spellcheck="false"><small class="hint">Herkese açık video olmalı. Uzun videolar ücretsiz kotada hata verebilir; olursa PDF/metin dene.</small>`
      : N.src === 'pdf'
        ? `<input type="file" id="nFile" accept="application/pdf"><small class="hint">${N.file ? esc(N.file.name) : 'Slayt veya ders notu PDF’i seç (en fazla 18 MB).'}</small>`
        : `<textarea id="nText" placeholder="Transkript veya ders metnini yapıştır…">${esc(N.text)}</textarea>`;
    return `
    <div class="hub-sec"><h3>Kaynaktan ders notu çıkar</h3>
      <div class="row wrap">${tab('yt', 'YouTube')}${tab('pdf', 'PDF')}${tab('text', 'Metin')}<span class="grow"></span>
        <select id="nLevel" style="width:auto"><option value="kisa"${N.level === 'kisa' ? ' selected' : ''}>Kısa özet</option><option value="detay"${N.level === 'detay' ? ' selected' : ''}>Detaylı not</option><option value="formul"${N.level === 'formul' ? ' selected' : ''}>Formül sayfası</option></select></div>
      ${input}
      <div class="row"><button class="btn pri" data-act="extract"${N.busy ? ' disabled' : ''}>${icon('sparkle')}${N.busy ? 'Hazırlanıyor…' : 'Not çıkar'}</button></div>
      ${N.err ? `<div class="hub-err">${esc(N.err)}</div>` : ''}
    </div>
    ${N.out ? `<div class="hub-sec"><div class="hub-note" id="nOut"></div>
      <div class="row wrap"><button class="btn pri" data-act="pinNote">${icon('pin')}Tuvale sabitle</button><button class="btn" data-act="copyNote">${icon('copy')}Kopyala</button><button class="btn" data-act="noteCards">${icon('sparkle')}Tekrar kartı üret</button></div></div>` : ''}`;
  }

  function viewReview() {
    const due = dueCards();
    if (!R.queue) R.queue = due.map(c => c.id);
    const cur = S.cards.find(c => c.id === R.queue[0]);
    const stat = `<small class="hint">Bugün tekrar: ${due.length} · toplam kart: ${S.cards.length}</small>`;
    const rev = cur
      ? `<div class="hub-sec"><h3>Tekrar — kalan ${R.queue.length}</h3><div class="hub-flip" id="rvCard"></div>
         ${R.shown ? `<div class="hub-rate"><button class="btn" data-rate="0">Tekrar<br><small>şimdi</small></button><button class="btn" data-rate="1">Zor</button><button class="btn pri" data-rate="2">İyi</button><button class="btn" data-rate="3">Kolay</button></div>` : `<button class="btn pri" data-act="reveal">Cevabı göster</button>`}</div>`
      : `<div class="hub-sec"><h3>Tekrar</h3><div class="hub-big">${S.cards.length ? 'Bugünlük bitti 🎉' : 'Henüz kart yok'}</div>${stat}</div>`;
    return `${rev}
    <div class="hub-sec"><h3>Kart ekle</h3>
      <textarea id="cQ" placeholder="Soru / ön yüz" style="min-height:60px"></textarea><textarea id="cA" placeholder="Cevap / arka yüz" style="min-height:60px"></textarea>
      <div class="row"><button class="btn pri" data-act="addCard">Ekle</button><small class="hint">Matematik için $...$ kullan. Ders notu sekmesinden otomatik kart da üretebilirsin.</small></div>
    </div>
    ${S.cards.length ? `<details class="hub-sec"><summary>Tüm kartlar (${S.cards.length})</summary><div class="hub-list" style="margin-top:8px">${S.cards.map(c => `<div class="hub-item"><div class="grow">${esc(c.q).slice(0, 90)}<small>${c.due <= today() ? 'bugün' : fmtDay(c.due)}${c.src ? ' · ' + esc(c.src) : ''}</small></div><button class="ico" data-act="delCard" data-id="${c.id}" title="Sil" aria-label="Sil">${icon('trash')}</button></div>`).join('')}</div></details>` : ''}`;
  }

  function mathInto(el, text) { if (ON.mdInto) ON.mdInto(el, text); else el.textContent = text; }

  function render() {
    dlg.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
    const p = pane(); if (!p) return;
    p.innerHTML = S.tab === 'calc' ? viewCalc() : S.tab === 'notes' ? viewNotes() : S.tab === 'review' ? viewReview() : viewToday();
    if (S.tab === 'calc') { calcLive(); unitLive(); formulaList(); }
    if (S.tab === 'notes' && N.out) mathInto($('nOut'), N.out);
    if (S.tab === 'review') { const c = S.cards.find(x => x.id === (R.queue || [])[0]); const el = $('rvCard'); if (c && el) mathInto(el, R.shown ? `${c.q}\n\n---\n\n${c.a}` : c.q); }
    updateBadge();
  }

  function calcLive() {
    const inp = $('calcIn'), out = $('calcOut'); if (!inp || !out) return;
    const v = inp.value.trim();
    if (!v) { out.innerHTML = '&nbsp;'; return; }
    try { const r = calc(v, { deg: S.deg, ans: S.ans }); const e = fmtEng(r); out.innerHTML = `${esc(fmtNum(r))}${e ? `<small>${esc(e)}</small>` : ''}`; out.dataset.val = r; }
    catch (err) { out.innerHTML = `<small class="hub-err">${esc(err.message)}</small>`; delete out.dataset.val; }
  }
  function unitLive() {
    const out = $('uOut'); if (!out) return;
    const v = parseFloat(String(U.val).replace(',', '.'));
    if (isNaN(v)) { out.innerHTML = '&nbsp;'; return; }
    out.textContent = `${fmtNum(convert(U.cat, v, U.from, U.to))} ${U.to}`;
  }
  function formulaList() {
    const el = $('fList'); if (!el) return;
    const q = ($('fSearch')?.value || '').toLowerCase().trim();
    const list = S.formulas.filter(f => !q || f.title.toLowerCase().includes(q) || f.latex.toLowerCase().includes(q));
    el.innerHTML = list.map(f => `<div class="hub-item"><div class="grow"><small>${esc(f.title)}</small><span data-fm="${f.id}"></span></div><button class="ico" data-act="fPin" data-id="${f.id}" title="Tuvale sabitle" aria-label="Tuvale sabitle">${icon('pin')}</button><button class="ico" data-act="fDel" data-id="${f.id}" title="Sil" aria-label="Sil">${icon('trash')}</button></div>`).join('') || '<small class="hint">Sonuç yok.</small>';
    el.querySelectorAll('[data-fm]').forEach(s => { const f = S.formulas.find(x => x.id === s.dataset.fm); if (f) mathInto(s, `$${f.latex}$`); });
  }

  /* ================= Olaylar ================= */
  const pin = md => { if (ON.cards && ON.app && ON.app.viewAnchor) { ON.cards.create(md, ON.app.viewAnchor()); toast('Tuvale sabitlendi'); close(); } else toast('Önce bir defter aç'); };

  dlg.addEventListener('click', async e => {
    const t = e.target.closest('button, input[type=checkbox]'); if (!t) return;
    const d = t.dataset;
    if (d.tab) { S.tab = d.tab; save(); render(); return; }
    if (d.ins !== undefined) { const i = $('calcIn'); const s = i.selectionStart ?? i.value.length; i.value = i.value.slice(0, s) + d.ins + i.value.slice(i.selectionEnd ?? s); i.focus(); i.setSelectionRange(s + d.ins.length, s + d.ins.length); calcLive(); return; }
    if (d.hist) { $('calcIn').value = d.hist; calcLive(); return; }
    if (d.nsrc) { N.src = d.nsrc; N.err = ''; render(); return; }
    if (d.rate !== undefined) {
      const c = S.cards.find(x => x.id === R.queue[0]); const q = +d.rate;
      if (c) { rate(c, q); R.queue.shift(); if (q === 0) R.queue.push(c.id); R.shown = false; save(); render(); }
      return;
    }
    switch (d.act) {
      case 'setTask': { const v = $('hubTaskIn').value.trim(); if (!v) return; S.task = v; save(); render(); break; }
      case 'focusTask': { const p = S.plans.find(x => x.id === d.p); const k = p && p.tasks.find(x => x.id === d.k); if (k) { S.task = k.text; S.taskRef = { p: d.p, k: d.k }; save(); render(); } break; }
      case 'snd': { const M = window.ON && window.ON.music; if (M) { if (d.k === 'off') M.stop(); else M.start(d.k); } break; }
      case 'sndMore': { close(); const M = window.ON && window.ON.music; if (M) M.open(); break; }
      case 'tg': timerToggle(); render(); break;
      case 'tr': timerReset(); render(); break;
      case 'finish': {
        countDone(); T.running = false; clearInterval(T.iv);
        if (S.taskRef) { const p = S.plans.find(x => x.id === S.taskRef.p); const k = p && p.tasks.find(x => x.id === S.taskRef.k); if (k) k.done = true; }
        S.task = null; S.taskRef = null; T.mode = 'work'; T.len = T.left = 25 * 60; save(); toast('Harika, bir görev tamam ✓'); render(); break;
      }
      case 'dropTask': S.task = null; S.taskRef = null; timerReset(); save(); render(); break;
      case 'chk': { const p = S.plans.find(x => x.id === d.p); const k = p && p.tasks.find(x => x.id === d.k); if (k) { k.done = t.checked; if (k.done) countDone(); else { const dd = today(); S.done[dd] = Math.max(0, (S.done[dd] || 1) - 1); } save(); render(); } break; }
      case 'shift': { const tt = today(); S.plans.forEach(p => p.tasks.forEach(k => { if (!k.done && k.date < tt) k.date = tt; })); save(); render(); break; }
      case 'makePlan': {
        try { const p = makePlan($('plCourse').value, $('plExam').value, $('plTopics').value); S.plans.push(p); save(); toast('Plan hazır'); render(); }
        catch (err) { toast(err.message, 3000); }
        break;
      }
      case 'delPlan': if (await (ON.app?.confirm ? ON.app.confirm('Planı sil', 'Bu plan ve görevleri silinecek.', 'Sil') : Promise.resolve(true))) { S.plans = S.plans.filter(p => p.id !== d.p); save(); render(); } break;
      case 'park': { const i = $('parkIn'), v = i.value.trim(); if (!v) return; S.park.unshift({ id: uid(), text: v }); save(); render(); $('parkIn')?.focus(); break; }
      case 'parkDel': S.park = S.park.filter(x => x.id !== d.id); save(); render(); break;
      case 'parkCard': { const p = S.park.find(x => x.id === d.id); if (p) pin('### Not\n' + p.text); break; }
      case 'deg': S.deg = !S.deg; save(); render(); break;
      case 'addF': { const ti = $('fTitle').value.trim(), la = $('fLatex').value.trim(); if (!ti || !la) { toast('Başlık ve LaTeX gerekli'); return; } S.formulas.unshift({ id: uid(), title: ti, latex: la }); save(); render(); break; }
      case 'fDel': S.formulas = S.formulas.filter(f => f.id !== d.id); save(); formulaList(); break;
      case 'fPin': { const f = S.formulas.find(x => x.id === d.id); if (f) pin(`### ${f.title}\n$$${f.latex}$$`); break; }
      case 'extract': {
        N.busy = true; N.err = ''; render();
        try { N.out = await extractNotes(); } catch (err) { N.err = err.message || String(err); }
        N.busy = false; render(); break;
      }
      case 'pinNote': pin(N.out); break;
      case 'copyNote': try { await navigator.clipboard.writeText(N.out); toast('Kopyalandı'); } catch { toast('Kopyalanamadı'); } break;
      case 'noteCards': {
        toast('Kartlar hazırlanıyor…');
        try { const cs = await makeCardsFromText(N.out); S.cards.push(...cs); R.queue = null; save(); toast(`${cs.length} kart eklendi`); S.tab = 'review'; render(); }
        catch (err) { N.err = err.message || String(err); render(); }
        break;
      }
      case 'reveal': R.shown = true; render(); break;
      case 'addCard': { const q = $('cQ').value.trim(), a = $('cA').value.trim(); if (!q || !a) { toast('Soru ve cevap gerekli'); return; } S.cards.push(newCard(q, a, 'Elle')); R.queue = null; save(); render(); break; }
      case 'delCard': S.cards = S.cards.filter(c => c.id !== d.id); R.queue = null; save(); render(); break;
      case 'backup': {
        const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `odak-not-calisma-yedek-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); break;
      }
      case 'restore': $('hubRestore').click(); break;
    }
  });

  dlg.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'calcIn') calcLive();
    else if (id === 'uVal') { U.val = e.target.value; unitLive(); }
    else if (id === 'fSearch') formulaList();
    else if (id === 'nUrl') N.url = e.target.value;
    else if (id === 'nText') N.text = e.target.value;
  });
  dlg.addEventListener('change', e => {
    const id = e.target.id;
    if (id === 'uCat') { U.cat = e.target.value; const k = Object.keys(UNITS[U.cat]); U.from = k[0]; U.to = k[1] || k[0]; render(); }
    else if (id === 'uFrom') { U.from = e.target.value; unitLive(); }
    else if (id === 'uTo') { U.to = e.target.value; unitLive(); }
    else if (id === 'nLevel') N.level = e.target.value;
    else if (id === 'nFile') { N.file = e.target.files[0] || null; render(); }
    else if (id === 'hubRestore') {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(txt => { const j = JSON.parse(txt); S = Object.assign(defaults(), j); R.queue = null; save(); render(); toast('Yedek yüklendi'); }).catch(() => toast('Yedek dosyası okunamadı'));
      e.target.value = '';
    }
  });
  dlg.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'calcIn') {
      try { const r = calc(e.target.value, { deg: S.deg, ans: S.ans }); S.ans = r; S.calcHist.unshift({ e: e.target.value, r: fmtNum(r) }); S.calcHist = S.calcHist.slice(0, 20); save(); render(); $('calcIn').value = ''; $('calcIn').focus(); } catch {}
    } else if (e.target.id === 'parkIn') dlg.querySelector('[data-act=park]').click();
    else if (e.target.id === 'hubTaskIn') dlg.querySelector('[data-act=setTask]').click();
  });

  // Sınavda yanlış yapılan sorular otomatik tekrar kartı olur
  window.addEventListener('on-quiz-answer', e => {
    const { q, correct } = e.detail || {};
    if (!q || correct || !q.q) return;
    if (S.cards.some(c => c.q === q.q)) return;
    const L = ['A', 'B', 'C', 'D'];
    S.cards.push(newCard(q.q, `**Doğru: ${L[q.answer]}) ${q.options[q.answer]}**\n\n${q.explanation || ''}`, 'Sınav'));
    R.queue = null; save(); updateBadge();
  });

  updateBadge();
  setInterval(updateBadge, 60000);
})();
