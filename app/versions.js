import { G$, reg } from './reg.js';
import { $, askOk, esc, icon, toast, uid } from './util.js';
import { Chars } from './data-io.js';
// История версий персонажа. Снимки лежат отдельно от файла персонажа: api.histGet / api.histSet
// (в приложении — userData/history/<id>.json, в браузере — localStorage), последние 30 на персонажа.
// Снимок делается сам: при изменении уровня или опыта (до изменения), при импорте и обновлении из файла,
// раз в день при первой правке (состояние до правки); и вручную — «Сохранить версию» с заметкой.
// «Посмотреть» — сводка отличий от текущего состояния; «Вернуть эту версию» — сначала снимок текущего, затем замена.
// VTT Workshop © Sardor Isakhodjaev
reg({ Versions: () => Versions });
const MAX = 30;
const KIND = { manual: 'вручную', level: 'уровень или опыт', import: 'импорт', day: 'начало дня', back: 'перед возвратом' };
// большие картинки, вписанные в файл (браузер), в снимок не идут: при возврате остаются текущие
const PICS = [c => [c, 'portrait'], c => [c.token || {}, 'img'], c => [c, 'bg']];
function pack(c) {
  const o = JSON.parse(JSON.stringify({ ...c, updated: undefined }));
  for (const f of PICS) {
    const [h, k] = f(o);
    if (typeof h[k] === 'string' && h[k].startsWith('data:') && h[k].length > 20000) h[k] = '@keep';
  }
  return JSON.stringify(o);
}
function unpack(j, cur) {
  const o = JSON.parse(j);
  PICS.forEach(f => {
    const [h, k] = f(o),
      [hc, kc] = f(cur || {});
    if (h[k] === '@keep') h[k] = (hc && hc[kc]) || '';
  });
  return o;
}
// уровень и опыт: что из этого есть у системы
const sigOf = c => {
  const d = (c && c.data) || {};
  return [c.xp, d.xp, d.level, d.total, (d.hist || []).length, (d.advance || []).length].map(x => x ?? '').join('|');
};
const day = t => new Date(t).toDateString();
const mem = new Map(); // id → { json, sig } — состояние при прошлом показе листа
const lists = new Map();
async function load(id) {
  if (!lists.has(id))
    lists.set(
      id,
      ((await api.histGet(id)) || []).filter(x => x && x.j)
    );
  return lists.get(id);
}
// снимок дописывается к списку на диске одной записью (hist:add): весь список из памяти окна больше не пишется —
// иначе он стирал снимки, которые туда положила сеть (версия игрока, правка поверх правки игрока; аудит сохранения, п. 1)
async function add(id, json, kind, note, name) {
  const L = await load(id);
  // тот же снимок подряд не повторяется
  if (L.length && L[L.length - 1].j === json && kind !== 'manual') return null;
  const v = { id: uid(), t: Date.now(), kind, note: note || '', name: name || '', j: json };
  if (api.histAdd)
    lists.set(
      id,
      ((await api.histAdd(id, v)) || []).filter(x => x && x.j)
    );
  else {
    L.push(v);
    while (L.length > MAX) L.shift();
    await api.histSet(id, L);
  }
  return v;
}
// список с диска заново (окно истории, правка персонажа по сети, данные поменяло другое окно)
const forget = id => (id ? lists.delete(id) : lists.clear());
document.addEventListener('vtt-char', e => forget(e.detail && e.detail.id));
const snap = (c, kind = 'manual', note = '') => (c && c.id ? add(c.id, pack(c), kind, note, c.name || '') : null);
// показ листа: изменился уровень или опыт — снимок прежнего состояния
function touch(c) {
  if (!c || !c.id) return;
  const m = mem.get(c.id),
    sig = sigOf(c);
  if (m && m.sig !== sig) add(c.id, m.json, 'level', 'Перед изменением уровня или опыта', c.name || '').catch(() => {});
  mem.set(c.id, { json: pack(c), sig });
}
// правка листа: первая за день — снимок состояния до правки
async function changed(c) {
  if (!c || !c.id) return;
  const m = mem.get(c.id);
  if (!m) return;
  const L = await load(c.id);
  if (L.some(x => day(x.t) === day(Date.now()))) return;
  await add(c.id, m.json, 'day', 'Первая правка за день: состояние до нее', c.name || '');
}
// ---------- сводка отличий ----------
const RU = {
  name: 'Имя',
  xp: 'Опыт',
  level: 'Уровень',
  total: 'Очки персонажа',
  attrs: 'Атрибуты',
  base: 'Характеристики',
  skills: 'Навыки',
  traits: 'Черты',
  feats: 'Черты',
  spells: 'Заклинания',
  equip: 'Снаряжение',
  items: 'Предметы',
  attacks: 'Атаки',
  stunts: 'Трюки',
  aspects: 'Аспекты',
  hist: 'Уровни класса',
  advance: 'Развитие',
  hp: 'Хиты',
  hpLost: 'Потеряно ЕЖ',
  fpLost: 'Потеряно ЕУ',
  conds: 'Состояния',
  coins: 'Монеты',
  texts: 'Backstory',
  journal: 'Журнал',
  campaign: 'Кампания',
};
const ru = p =>
  p
    .split('.')
    .map(k => RU[k] || k)
    .join(' → ');
const label = x => (x && typeof x === 'object' ? String(x.name || x.title || x.id || x.cls || '').slice(0, 60) : String(x).slice(0, 60));
const show = v => (v === undefined || v === null || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'да' : 'нет') : String(v).slice(0, 60));
// что служебное и в сводку не идет
const SKIP = new Set([
  'updated',
  'tpl',
  'token',
  'fields',
  'gcs',
  'theme',
  'colors',
  'font',
  'portrait',
  'bg',
  'bgDim',
  'bgPal',
  'calendar',
  'id',
  'wiz',
]);
function diff(a, b) {
  const nums = [],
    lists = [];
  const walk = (x, y, path, depth) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (Array.isArray(x) || Array.isArray(y)) {
      const A = (x || []).map(label).filter(Boolean),
        B = (y || []).map(label).filter(Boolean),
        cnt = L => L.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map()),
        ca = cnt(A),
        cb = cnt(B),
        plus = [...cb].filter(([k, n]) => n > (ca.get(k) || 0)).map(([k]) => k),
        minus = [...ca].filter(([k, n]) => n > (cb.get(k) || 0)).map(([k]) => k);
      lists.push({ path, was: (x || []).length, now: (y || []).length, plus, minus, same: !plus.length && !minus.length });
      return;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object' && depth < 4) {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)]))
        if (!SKIP.has(k)) walk(x[k], y[k], path ? path + '.' + k : k, depth + 1);
      return;
    }
    if ((x && typeof x === 'object') || (y && typeof y === 'object')) return void nums.push({ path, was: '…', now: 'изменено' });
    nums.push({ path, was: show(x), now: show(y) });
  };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (SKIP.has(k)) continue;
    if (k === 'data') walk(a.data || {}, b.data || {}, '', 0);
    else walk(a[k], b[k], k, 1);
  }
  return { nums, lists };
}
function diffHtml(old, cur) {
  const { nums, lists } = diff(old, cur);
  if (!nums.length && !lists.length) return '<p class="muted">Отличий от текущего состояния нет.</p>';
  const cut = (L, n) => L.slice(0, n).map(esc).join(', ') + (L.length > n ? ` и еще ${L.length - n}` : '');
  return (
    '<p class="muted small">Слева — как было в этой версии, справа — как сейчас.</p>' +
    (nums.length
      ? `<table class="ver-t"><tr><th>Что</th><th>В версии</th><th>Сейчас</th></tr>${nums
          .slice(0, 60)
          .map(n => `<tr><td>${esc(ru(n.path))}</td><td>${esc(n.was)}</td><td>${esc(n.now)}</td></tr>`)
          .join('')}</table>${nums.length > 60 ? `<p class="muted small">И еще ${nums.length - 60} отличий.</p>` : ''}`
      : '') +
    (lists.length
      ? `<ul class="ver-d">${lists
          .map(
            l =>
              `<li><b>${esc(ru(l.path))}</b>: было ${l.was}, сейчас ${l.now}${l.minus.length ? `; только в версии: ${cut(l.minus, 8)}` : ''}${
                l.plus.length ? `; появилось после: ${cut(l.plus, 8)}` : ''
              }${l.same && l.was === l.now ? '; состав тот же, изменились записи' : ''}</li>`
          )
          .join('')}</ul>`
      : '')
  );
}
// ---------- окно ----------
async function open() {
  const st = G$.state,
    c = st && st.char;
  if (!c) return toast('Открой персонажа, чтобы увидеть его версии', 'bad');
  forget(c.id);
  const L = await load(c.id);
  const row = v =>
    `<li data-verid="${v.id}"><span class="ver-w"><b>${G$.Qol.dt(v.t)}</b> <small class="badge">${KIND[v.kind] || v.kind}</small>${
      v.note ? ` <span>${esc(v.note)}</span>` : ''
    }</span><span class="row gap"><button type="button" class="btn ghost sm" data-ver="view">Посмотреть</button>` +
    `<button type="button" class="btn ghost sm" data-ver="back">Вернуть эту версию</button>` +
    `<button type="button" class="x" data-ver="del" data-tip="Удалить версию" aria-label="Удалить версию">×</button></span></li>`;
  const box = G$.Rules.modal(
    `<h2>История версий: ${esc(c.name || 'Без имени')}</h2>` +
      '<div class="row gap ver-new"><input id="verNote" placeholder="Заметка к версии (необязательно)" aria-label="Заметка к версии">' +
      `<button type="button" class="btn" data-ver="save">${icon('check')}Сохранить версию</button></div>` +
      `<p class="muted small">Версии сохраняются сами: при смене уровня или опыта, при импорте и раз в день. Хранятся последние ${MAX}.</p>` +
      (L.length
        ? `<ul class="ver-l">${[...L].reverse().map(row).join('')}</ul>`
        : '<p class="muted ver-empty">Версий пока нет. Нажми «Сохранить версию», чтобы запомнить персонажа таким, какой он сейчас.</p>') +
      '<div id="verDiff" aria-live="polite"></div>',
    'wide ver'
  );
  box.onclick = async e => {
    const b = e.target.closest('[data-ver]');
    if (!b) return;
    const k = b.dataset.ver,
      li = b.closest('[data-verid]'),
      v = li && L.find(x => x.id === li.dataset.verid);
    if (k === 'save') {
      await snap(c, 'manual', $('#verNote', box).value.trim());
      toast('Версия сохранена');
      return open();
    }
    if (!v) return;
    if (k === 'view') {
      $('#verDiff', box).innerHTML = `<h3>Версия от ${G$.Qol.dt(v.t)}</h3>${diffHtml(unpack(v.j, c), JSON.parse(pack(c)))}`;
      $('#verDiff', box).scrollIntoView({ block: 'nearest' });
      return;
    }
    if (k === 'del') {
      if (api.histDel) await api.histDel(c.id, v.id);
      else {
        L.splice(L.indexOf(v), 1);
        await api.histSet(c.id, L);
      }
      return open();
    }
    if (k === 'back') {
      if (!(await askOk(`Вернуть версию от ${G$.Qol.dt(v.t)}? Текущее состояние сначала сохранится отдельной версией.`, 'Вернуть'))) return;
      await snap(c, 'back', 'Перед возвратом к версии от ' + G$.Qol.dt(v.t));
      // правка листа идет: ее снимок (для «Отмена») старше возвращаемой версии и затер бы ее — правка закрывается
      if (G$.Sheet && G$.Sheet.editing && G$.Sheet.editing()) {
        G$.Sheet.edit(false);
        if (G$.state) G$.state.editSnap = null;
      }
      // номер версии и пометки сети — текущие: возвращенная версия — новая правка, а не копия старой
      // (иначе у игрока ее запись считалась бы старой копией листа, у ведущего — записью поверх правки игрока)
      const o = unpack(v.j, c),
        id = c.id,
        keep = {};
      for (const k of ['rev', 'netHost', 'netRun', 'netMine', 'netBy', 'netByKey', 'netAccess'])
        if (c[k] !== undefined) keep[k] = c[k];
        else delete o[k];
      for (const key of Object.keys(c)) delete c[key];
      Object.assign(c, o, { id }, keep);
      await Chars.save(c);
      mem.set(id, { json: pack(c), sig: sigOf(c) });
      if (st.hist && st.hist.id === id) st.hist = null;
      G$.Rules.close && G$.Rules.close();
      const m = $('#mdl');
      if (m) m.remove();
      toast('Версия возвращена');
      G$.render();
    }
  };
}
G$.Qol.act('versions', open);
const Versions = { touch, changed, snap, open, load, diff, forget, MAX };
export { Versions };
