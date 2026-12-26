import { bus } from './reg.js';
import { esc } from './util.js';
// Стол: недавние действия персонажа для боевой панели (решение автора 26.12.2026 по Combat Booster: «7 да»).
// Запоминаются броски персонажа и его атаки по цели, последние шесть разных. Числа не хранятся как истина: кнопка берется
// живая — та же, что сейчас в окне персонажа (навык, рана и состояния уже учтены); если такой больше нет — прежний бросок.
// Хранение — vtt:recent, у каждого на своем компьютере. VTT Workshop © Sardor Isakhodjaev
const KEY = 'vtt:recent',
  N = 6;
let M = null;
const all = () => {
  if (M) return M;
  try {
    M = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (e) {
    M = {};
  }
  return M;
};
// название без места удара и цели: «Large Knife (торс): атака» и «Large Knife: атака» — одно действие
const key = s =>
  String(s || '')
    .replace(/\s*\([^)]*\)\s*(?=:|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
function add(cid, name, spec) {
  const A = all(),
    k = key(name);
  if (!cid || !k) return;
  A[cid] = [{ k, name: String(name).slice(0, 80), ...(spec ? { spec } : {}) }, ...(A[cid] || []).filter(x => x.k !== k)].slice(0, N);
  const ids = Object.keys(A);
  if (ids.length > 60) delete A[ids.find(x => x !== cid)];
  try {
    localStorage.setItem(KEY, JSON.stringify(A));
  } catch (e) {
    /* без недавних */
  }
  bus.emit('recent', cid);
}
bus.on('preRoll', c => {
  const s = c && (c.raw || c.spec);
  if (!s || !s.cid || s._final || !s.title || (s.tags || []).includes('dmg') || /^Урон/.test(s.title)) return;
  const { tgt: _t, _notes, ...spec } = s;
  add(s.cid, s.title, spec);
});
bus.on('strike', e => {
  if (e.att && e.att.charId && e.a) add(e.att.charId, e.a.name + ': атака');
});
// html — нынешние атаки и броски окна персонажа (quick.js): живые кнопки по названию броска
function html(cid, src) {
  const L = all()[cid] || [];
  if (!L.length) return '';
  const tp = document.createElement('template');
  tp.innerHTML = src;
  const live = new Map();
  for (const b of tp.content.querySelectorAll('button[data-wroll]')) {
    try {
      const ttl = JSON.parse(b.dataset.wroll).title,
        row = b.closest('.qw-arow'),
        en = row && row.querySelector('[data-tip]');
      b.dataset.rname = ttl;
      if (!live.has(key(ttl))) live.set(key(ttl), b);
      // удар по цели записан английским названием из данных: оно в подсказке строки
      if (en && !/^Урон/.test(ttl) && !live.has(key(en.dataset.tip + ': атака'))) live.set(key(en.dataset.tip + ': атака'), b);
    } catch (e) {
      /* не бросок */
    }
  }
  for (const b of tp.content.querySelectorAll('button[data-qg]')) {
    const k = key(b.dataset.qg.split('|')[0]);
    if (!live.has(k)) live.set(k, b);
  }
  return `<div class="arg-rec">${L.map((x, i) => {
    const b = live.get(x.k) || live.get(x.k.replace(/^.*?:\s*/, '')) || live.get(x.k.replace(/:\s*[^:]*$/, ''));
    if (b) {
      const c = b.cloneNode(true),
        v = b.dataset.qg ? b.dataset.qg.split('|')[1] : (b.textContent || '').trim();
      c.className = 'btn ghost sm arg-rb';
      c.innerHTML = `<span>${esc(b.dataset.rname || x.name)}</span><b>${esc(v)}</b>`;
      return c.outerHTML;
    }
    return x.spec ? `<button type="button" class="btn ghost sm arg-rb" data-argrec="${i}"><span>${esc(x.name)}</span></button>` : '';
  }).join('')}</div>`;
}
const Recent = { add, html, has: cid => !!(all()[cid] || []).length, get: (cid, i) => (all()[cid] || [])[i] };
export { Recent };
