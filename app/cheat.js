import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { $, $$, esc, smartHit } from './util.js';
import { D20COVER, DEF_RU, MAN, MOVE_RU, rangeModBy, rofBonus } from './combat.js';
// «Шпаргалка боя»: один экран по системе — только из того, что уже есть в данных и коде приложения.
// GURPS и сеттинги на нем: маневры (combat.js), бонус за число выстрелов, штраф за дальность, состояния (conds.js).
// D&D и PF2e: укрытие (combat.js) и состояния; списка действий боя в данных приложения нет — так и сказано в окне.
// FoM2: лестница, последствия и стресс из system.json, состояния стола. Ссылки на страницы — только те, что записаны в коде.
// Открывается кнопкой с data-qol="cheat": с листа (шапка листа), со стола (вкладка «Бой») и из справки.
// VTT Workshop © Sardor Isakhodjaev
reg({ Cheat: () => Cheat });
const SYS = [
  ['gurps4', 'GURPS и АвПП'],
  ['dnd2024', 'D&D 5.5e'],
  ['pf2e', 'Pathfinder 2e'],
  ['fate-fom2', 'FoM2'],
];
const sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
// таблица «от — до: значение» из функции правила: границы берутся из самой функции, а не пишутся здесь заново
function bands(f, from, to) {
  const out = [];
  for (let n = from; n <= to; n++) {
    const v = f(n),
      l = out[out.length - 1];
    if (l && l.v === v) l.b = n;
    else out.push({ a: n, b: n, v });
  }
  return out;
}
const tbl = (head, rows) =>
  `<table class="cs-t"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const conds = eng => {
  const L = G$.Conds.list(eng === 'fate-fom2' ? 'fom2' : eng).filter(c => !/^m-/.test(c.id));
  return (
    `<section class="cs-s cs-wide"><h3>Состояния <small class="muted">${L.length}</small></h3><dl class="cs-c">` +
    L.map(
      c => `<div data-csrow="1"><dt>${G$.Conds.symHtml ? G$.Conds.symHtml(c) : ''}${esc(c.name)}</dt><dd>${esc(c.desc || '—')}</dd></div>`
    ).join('') +
    '</dl></section>'
  );
};
const none = what => `<p class="muted small cs-none">${what}</p>`;
function gurps() {
  const man = Object.entries(MAN)
    .filter(([k]) => k)
    .map(([, v]) => [`<b>${esc(v[0])}</b>`, esc(MOVE_RU[v[1]] || '—'), esc(DEF_RU[v[2]] || 'любые'), esc(v[3] || '')]);
  const rof = bands(rofBonus, 1, 60).filter(x => x.v);
  const rng = bands(n => rangeModBy(n, ''), 1, 1500);
  return (
    `<section class="cs-s cs-wide"><h3>Маневры <small class="muted">Basic Set, с. 363–366</small></h3>` +
    tbl(['Маневр', 'Движение', 'Активные защиты', 'Что меняет'], man).replace('<table', '<table data-cs="man"') +
    '</section>' +
    `<section class="cs-s"><h3>Число выстрелов <small class="muted">Basic Set, с. 373</small></h3>` +
    tbl(
      ['Выстрелов', 'К попаданию'],
      rof.map((x, i) => [i === rof.length - 1 ? `${x.a} и больше` : x.a === x.b ? String(x.a) : `${x.a}–${x.b}`, sg(x.v)])
    ) +
    '</section>' +
    `<section class="cs-s"><h3>Дальность <small class="muted">Basic Set, с. 550</small></h3>` +
    tbl(
      ['До цели, ярдов', 'Штраф'],
      rng.map((x, i) => [i === rng.length - 1 ? `больше ${x.a - 1}` : `до ${x.b}`, sg(x.v)])
    ) +
    '</section>' +
    conds('gurps4')
  );
}
function d20(k, eng, name) {
  const C = D20COVER[k];
  return (
    `<section class="cs-s"><h3>Укрытие</h3>` +
    tbl(
      ['Укрытие', 'К КД цели'],
      C.list.map(([, n, v]) => [esc(n), sg(v)])
    ) +
    `<p class="muted small">${esc(C.ref)}.</p></section>` +
    `<section class="cs-s"><h3>Действия в бою</h3>${none(`Списка действий боя для ${name} в данных приложения нет: здесь только то, что приложение знает само. Описания действий — в справочнике правил (Ctrl+Q).`)}</section>` +
    conds(eng)
  );
}
function fom(S) {
  if (!S) return none('Данные системы не загружены.') + conds('fate-fom2');
  const lad = Object.entries(S.ladder || {}).sort((a, b) => Number(b[0]) - Number(a[0]));
  return (
    (lad.length
      ? `<section class="cs-s"><h3>Лестница</h3>${tbl(
          ['Значение', 'Слово'],
          lad.map(([n, w]) => [sg(Number(n)), esc(w)])
        )}</section>`
      : '') +
    ((S.consequences || []).length
      ? `<section class="cs-s"><h3>Последствия</h3>${tbl(
          ['Последствие', 'Поглощает'],
          S.consequences.map(c => [esc(c.name), String(c.value)])
        )}</section>`
      : '') +
    (S.resources
      ? `<section class="cs-s"><h3>Стресс и мана</h3>${tbl(
          ['Шкала', 'Основа', 'Навык'],
          Object.values(S.resources).map(r => [esc(r.name), String(r.base), esc(r.skill || '—')])
        )}</section>`
      : '') +
    `<section class="cs-s"><h3>Действия в бою</h3>${none('Списка действий для FoM2 в данных приложения нет.')}</section>` +
    conds('fate-fom2')
  );
}
// система по месту вызова: лист — система персонажа, стол — система сцены или кампании
function engHere() {
  const st = G$.state || {};
  if (st.view === 'char' && st.sys) return st.sys.engine;
  if (st.view === 'table' && TS.sc) {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      id = TS.sc.csys || (B && B.sys) || '';
    if (id) {
      const S = G$.Sys.now(id);
      return (S && S.engine) || G$.Conds.eng(id);
    }
  }
  return '';
}
let cur = 'gurps4';
async function open(b, e, eng) {
  cur = eng || engHere() || cur;
  if (!SYS.some(x => x[0] === cur)) cur = 'gurps4';
  const S = cur === 'fate-fom2' ? await api.sysGet('fom2').catch(() => null) : null;
  const body =
    cur === 'gurps4' ? gurps() : cur === 'dnd2024' ? d20('dnd', 'dnd2024', 'D&D') : cur === 'pf2e' ? d20('pf2e', 'pf2e', 'PF2e') : fom(S);
  const box = G$.Rules.modal(
    '<h2>Шпаргалка боя</h2>' +
      `<div class="row gap wrap cs-top"><span class="cs-tabs" role="tablist" aria-label="Система">${SYS.map(
        ([k, n]) =>
          `<button type="button" role="tab" class="btn sm${k === cur ? '' : ' ghost'}" data-cssys="${k}" aria-selected="${k === cur}">${n}</button>`
      ).join('')}</span><input type="search" class="cs-q" placeholder="Найти в шпаргалке" aria-label="Найти в шпаргалке"></div>` +
      `<div class="cs-body" data-cseng="${cur}">${body}</div>` +
      '<p class="muted small">Собрано из данных приложения; формулировки свои. Полные правила — в книгах системы.</p>',
    'wide cheat'
  );
  box.onclick = ev => {
    const t = ev.target.closest('[data-cssys]');
    if (t) open(null, null, t.dataset.cssys);
  };
  $('.cs-q', box).oninput = ev => {
    const q = ev.target.value.trim();
    $$('.cs-t tr:not(:first-child), [data-csrow]', box).forEach(r => (r.hidden = !!q && !smartHit(r.textContent, q)));
  };
}
G$.Qol.act('cheat', open);
const Cheat = { open, bands, SYS };
export { Cheat };
