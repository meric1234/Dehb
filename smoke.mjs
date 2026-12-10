import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 1. Tüm .js dosyaları sözdizimi kontrolünden geçmeli
const jsFiles = fs.readdirSync(root).filter(f => f.endsWith('.js'));
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'pipe' });
}
console.log(`✓ ${jsFiles.length} JS dosyası sözdizimi kontrolünden geçti`);

// 2. index.html içindeki tüm yerel script dosyaları diskte ve sw.js APP_SHELL içinde olmalı
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swJs = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const localScripts = [...indexHtml.matchAll(/<script[^>]+src="([^"]+)"/g)]
  .map(m => m[1])
  .filter(src => !src.startsWith('http://') && !src.startsWith('https://'));

assert.ok(localScripts.length > 0, 'index.html içinde yerel script bulunamadı');
for (const src of localScripts) {
  assert.ok(fs.existsSync(path.join(root, src)), `Eksik script dosyası: ${src}`);
  assert.ok(swJs.includes(`./${src}`), `sw.js APP_SHELL içinde eksik: ./${src}`);
}
console.log(`✓ ${localScripts.length} yerel script dosyası diskte ve sw.js APP_SHELL içinde mevcut`);

// 3. core.js ve icons.js çalışma testi (ON.bus + ON.registerModule + ON.icon)
const sandbox = {
  window: {},
  console,
  CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } }
};
sandbox.window.window = sandbox.window;
sandbox.window.dispatchEvent = () => {};
vm.createContext(sandbox);

vm.runInContext(fs.readFileSync(path.join(root, 'icons.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'core.js'), 'utf8'), sandbox);

const { ON } = sandbox.window;
assert.ok(ON.icon('timer').includes('<svg'), 'ON.icon SVG üretmeli');

let busPayload = null;
const unsub = ON.bus.on('test-event', d => { busPayload = d; });
ON.bus.emit('test-event', { ok: 42 });
assert.deepEqual(busPayload, { ok: 42 });
unsub();
ON.bus.emit('test-event', { ok: 99 });
assert.deepEqual(busPayload, { ok: 42 }, 'off/unsub sonrası dinleyici tetiklenmemeli');

let modInitCtx = null;
let modNb = null;
ON.registerModule({
  id: 'sample-mod',
  init(ctx) { modInitCtx = ctx; },
  onNotebookChange(nb) { modNb = nb; }
});
ON.initModules({ app: { ready: true } });
assert.deepEqual(modInitCtx, { app: { ready: true } });
ON.notifyNotebookChange({ id: 'nb-1', title: 'Fizik' });
assert.deepEqual(modNb, { id: 'nb-1', title: 'Fizik' });

console.log('✓ core.js (ON.bus, ON.registerModule) ve icons.js testleri geçti');

// 4. study-stats.js birim testleri
const storeMap = new Map();
sandbox.localStorage = {
  getItem: k => storeMap.get(k) ?? null,
  setItem: (k, v) => storeMap.set(k, String(v))
};
vm.runInContext(fs.readFileSync(path.join(root, 'study-stats.js'), 'utf8'), sandbox);
const { stats } = sandbox.window.ON;
assert.ok(stats, 'ON.stats tanımlı olmalı');
const nowTs = Date.now();
stats.addSession({ minutes: 25, folderName: 'Termodinamik', ts: nowTs });
stats.addSession({ minutes: 40, folderName: 'Mukavemet', ts: nowTs - 86400000 });
const weekly = stats.getWeeklySummary(nowTs);
assert.equal(weekly.todayTotal, 25);
assert.equal(weekly.weekTotal, 65);
assert.equal(stats.getStreak(nowTs), 2);
const tomorrow = new Date(nowTs + 2 * 86400000).toISOString().slice(0, 10);
stats.addExam('Termodinamik', tomorrow);
const rec = stats.getRecommendations(nowTs);
assert.equal(rec.top?.course, 'Termodinamik');
console.log('✓ study-stats.js haftalık özet, seri ve sınav öneri testleri geçti');
