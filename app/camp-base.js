import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { HTM, esc, icon, toast, uid, askOk, numRu } from './util.js';
import { Party } from './party.js';
import { PartyMoney } from './party-money.js';
import { dayIndex, hourF } from './cal-calc.js';
// База партии: лагерь, крепость, дом или корабль (решение автора 26.12.2026 по модулю Camp: «лагерь или крепость партии да»).
// Постройки с уровнями и пользой, стройка по календарю кампании, оплата из казны, занятия персонажей на время простоя.
// Чисел приложение не предлагает: цену, срок и пользу пишет ведущий, готовые названия — только подсказки в поле.
// Хранится в записи партии кампании (party.js) → base = { name, kind, scene, show, clock, last, rooms, jobs }:
//   rooms — { id, name, use, cost, days, st: 'plan' | 'work' | 'done', lvl, left, paid }, jobs — { id, who, what, days, left, st, res }.
// Время — день календаря кампании; без календаря — base.clock, его прибавляет table-party.js по событию timePass.
// Игрокам уходит pub(base), только если ведущий включил «Показывать игрокам» (net.js, журнал партии).
// Модуль ленивый (lazy.js → campBase). VTT Workshop © Sardor Isakhodjaev
const KINDS = ['Лагерь', 'Крепость', 'Дом', 'Корабль'];
const IDEAS = ['Казарма', 'Кузница', 'Кухня', 'Лазарет', 'Библиотека', 'Мастерская', 'Конюшня', 'Склад', 'Часовня', 'Сад', 'Темница', 'Башня', 'Стена', 'Ворота', 'Ров', 'Мост']; // prettier-ignore
const r2 = n => Math.round(Number(n) * 100) / 100,
  pos = v => Math.max(0, r2(String(v ?? '').replace(',', '.')) || 0);
const camp = () => (TS.store && TS.store.camp) || '';
const kit = () => G$.Table && G$.Table.kit;
const money = () => PartyMoney.cashOf(Party.of(camp()));
const daysRu = n => {
  const x = Math.ceil(n * 10) / 10,
    k = Math.floor(x);
  if (x !== k) return numRu(x) + ' дня';
  const a = k % 10,
    b = k % 100;
  return `${k} ${a === 1 && b !== 11 ? 'день' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'дня' : 'дней'}`;
};
function baseOf(make) {
  const P = Party.of(camp());
  if (!P.base && make) P.base = { name: '', kind: KINDS[0], scene: '', show: false, clock: 0, rooms: [], jobs: [] };
  const B = P.base;
  if (B) for (const k of ['rooms', 'jobs']) B[k] = Array.isArray(B[k]) ? B[k] : [];
  return B || null;
}
// который сейчас день: календарь кампании, иначе счет прошедших дней
async function today(B) {
  const T = kit(),
    tr = T && T.travel;
  if (!camp()) return { d: Number(B.clock) || 0, cal: false };
  // календарь читает стол; пока стол не открыт, сроки ждут
  if (!tr || !tr.readCal || !tr.calK) return null;
  const K = await tr.calK(),
    t = (await tr.readCal()) || (await tr.firstCal(K));
  return t ? { d: dayIndex(K, t) + hourF(t) / 24, cal: true } : null;
}
const finish = r => {
  r.st = 'done';
  r.left = 0;
  delete r.paid;
};
// время прошло: стройки и занятия продвигаются; готовые — сообщение. true — что-то поменялось
async function sync() {
  await Party.load();
  const B = baseOf();
  if (!B) return false;
  const c0 = camp(),
    N = await today(B);
  if (!N || camp() !== c0 || baseOf() !== B) return false;
  // сменился способ счета (завели или убрали календарь): отсчет с этого дня
  const was = B.last && B.last.cal === N.cal ? B.last.d : N.d,
    dt = N.d - was,
    said = [];
  if (B.last && !dt && B.last.cal === N.cal) return false;
  B.last = N;
  for (const r of [...B.rooms, ...B.jobs]) {
    if (r.st !== 'work') continue;
    // календарь отмотали назад — срок возвращается, но не больше полного
    r.left = Math.min(Number(r.days) || 0, (Number(r.left) || 0) - dt);
    if (r.left > 1e-6) continue;
    if (r.what === undefined) r.lvl = (Number(r.lvl) || 0) + 1;
    finish(r);
    said.push(
      r.what === undefined
        ? `${r.name}: ${r.lvl > 1 ? `готов уровень ${r.lvl}` : 'построено'}`
        : `${await whoName(r.who)}: закончено «${r.what}»`
    );
  }
  if (said.length) say(B, said.join('. '));
  await Party.save();
  draw();
  return true;
}
function say(B, text) {
  toast(text);
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who: B.name || 'База партии', text, vis: B.show ? 'open' : 'gm' });
}
const names = new Map();
async function whoName(id) {
  if (!id) return 'Партия';
  const c = TS.chars[id];
  if (c) return c.name || 'Без имени';
  if (!names.has(id)) names.set(id, ((await api.charLoad(id).catch(() => null)) || {}).name || 'Персонаж');
  return names.get(id);
}
// оплата из казны: false — не хватает
function pay(sum) {
  const c = money();
  if (sum > c.amount + 1e-9) {
    toast(`В казне ${numRu(r2(c.amount))} ${c.unit}, нужно ${numRu(sum)}`, 'bad');
    return false;
  }
  c.amount = r2(c.amount - sum);
  return true;
}
// начать стройку или улучшение: cost и days уже в записи
function start(r) {
  const cost = pos(r.cost);
  if (!pay(cost)) return false;
  Object.assign(r, { st: 'work', left: pos(r.days), paid: cost });
  if (!r.left) {
    r.lvl = (Number(r.lvl) || 0) + 1;
    finish(r);
  }
  if (cost && G$.CampLog) G$.CampLog.add('money', `Из казны на «${r.name}»: ${numRu(cost)} ${money().unit}, осталось ${numRu(money().amount)}`, { amount: -cost, unit: money().unit }, { quiet: true }); // prettier-ignore
  return true;
}
// отменить начатое: деньги — обратно в казну
function stop(r) {
  const c = money();
  c.amount = r2(c.amount + (Number(r.paid) || 0));
  r.st = Number(r.lvl) > 0 ? 'done' : 'plan';
  r.left = 0;
  delete r.paid;
}
// что видят игроки: без цен и без задумок ведущего
function pub(P, nameOf) {
  const B = P && P.base;
  if (!B || !B.show) return null;
  const st = r => ({ st: r.st, left: r.st === 'work' ? Math.max(0, Number(r.left) || 0) : 0 });
  return {
    name: B.name || '',
    kind: B.kind || '',
    rooms: (B.rooms || []).filter(r => r.st !== 'plan' || r.lvl).map(r => ({ name: r.name, use: r.use || '', lvl: Number(r.lvl) || 0, ...st(r) })), // prettier-ignore
    jobs: (B.jobs || []).map(j => ({ who: nameOf(j.who), what: j.what, res: j.res || '', ...st(j) })),
  };
}
// вид игрока в журнале партии
function pubHtml(b) {
  if (!b) return '';
  return HTM`<h4>${icon('u-home')}${esc(b.name || 'База партии')} <small class="muted">${esc((b.kind || '').toLowerCase())}</small></h4>${
    b.rooms.length
      ? `<ul class="tb-loot">${b.rooms
          .map(
            r =>
              `<li><span>${esc(r.name)}${r.lvl > 1 ? ` <small class="muted">ур. ${r.lvl}</small>` : ''}${r.use ? `<br><small class="muted">${esc(r.use)}</small>` : ''}</span>${r.st === 'work' ? `<small>еще ${daysRu(r.left)}</small>` : ''}</li>`
          )
          .join('')}</ul>`
      : '<p class="muted small">Построек пока нет.</p>'
  }${
    b.jobs.length
      ? `<h4>Занятия</h4><ul class="tb-loot">${b.jobs
          .map(
            j =>
              `<li><span>${esc(j.who)}: ${esc(j.what)}${j.res ? `<br><small class="muted">${esc(j.res)}</small>` : ''}</span><small>${j.st === 'work' ? 'еще ' + daysRu(j.left) : 'готово'}</small></li>`
          )
          .join('')}</ul>`
      : ''
  }`;
}

// ---------- окно ведущего ----------
let box = null,
  edit = '', // открытая карточка постройки
  add = ''; // открытая форма: room — постройка, job — занятие (решение автора 27.12.2026: формы — по кнопке)
const bar = r => {
  const d = Number(r.days) || 0,
    p = d ? Math.max(0, Math.min(100, (1 - (Number(r.left) || 0) / d) * 100)) : 100;
  return `<span class="cb-bar" data-tip="Осталось ${daysRu(Number(r.left) || 0)}"><i style="width:${p.toFixed(1)}%"></i><b>еще ${daysRu(Number(r.left) || 0)}</b></span>`;
};
const fld = (id, k, v, n, more = '') => `<label class="f">${n}<input data-cbf="${id}|${k}" value="${esc(String(v ?? ''))}"${more}></label>`;
const NUM = ' inputmode="decimal" autocomplete="off"';
function roomHTML(r, unit) {
  const open = edit === r.id,
    lvl = Number(r.lvl) || 0,
    b = (k, n, t = '', cls = 'btn ghost sm') =>
      `<button type="button" class="${cls}" data-cb="${k}|${r.id}"${t ? ` data-tip="${esc(t)}"` : ''}>${n}</button>`;
  const cost = pos(r.cost),
    sum = `${cost ? `${numRu(cost)} ${esc(unit)}` : 'без оплаты'}, ${pos(r.days) ? daysRu(pos(r.days)) : 'сразу'}`;
  const act =
    r.st === 'work'
      ? `${bar(r)}${b('stop', 'Отменить', 'Прекратить работу и вернуть деньги в казну')}`
      : r.st === 'plan'
        ? `<small class="muted">${sum}</small>${b('go', 'Построить')}`
        : '';
  return HTM`<li class="cb-r${open ? ' open' : ''}"><div class="cb-l"><button type="button" class="cb-n" data-cb="open|${r.id}" aria-expanded="${open}"><b>${esc(r.name)}</b>${
    lvl ? `<small>ур. ${lvl}</small>` : `<small>${r.st === 'work' ? 'строится' : 'замысел'}</small>`
  }</button><span class="cb-u">${esc(r.use || '')}</span><span class="cb-a">${act}</span></div>${
    open
      ? HTM`<div class="cb-ed"><div class="cb-g">${fld(r.id, 'name', r.name, 'Название')}${fld(r.id, 'use', r.use, 'Польза')}</div>${
          r.st === 'work'
            ? ''
            : `<div class="cb-g">${fld(r.id, 'cost', r.cost ? numRu(r.cost) : '', `Цена${lvl ? ` уровня ${lvl + 1}` : ''}, ${esc(unit || 'из казны')}`, NUM)}${fld(r.id, 'days', r.days ? numRu(r.days) : '', 'Срок, дней', NUM)}</div>`
        }<div class="row gap">${r.st === 'done' ? b('go', `Улучшить до уровня ${lvl + 1}`) : ''}<span class="sp"></span>${b('del', `${icon('delete')}Убрать`)}</div></div>`
      : ''
  }</li>`;
}
// заголовок раздела с кнопкой; главная (золотая) кнопка в окне одна
const head = (k, name, btn, main) =>
  `<div class="cb-h"><h3>${name}</h3>${
    add === k ? '' : `<button type="button" class="btn${main ? '' : ' ghost'} sm" data-cb="add|${k}">${icon('u-add')}${btn}</button>`
  }</div>`;
const addBtns = n =>
  `<span class="cb-ab"><button type="button" class="btn ghost sm" data-cb="add|">Отмена</button><button type="submit" class="btn sm">${n}</button></span>`;
async function html() {
  const B = baseOf(true),
    P = Party.of(camp()),
    c = money(),
    unit = c.unit || '',
    plan = r2(B.rooms.filter(r => r.st === 'plan').reduce((s, r) => s + pos(r.cost), 0)),
    who = await Promise.all(P.members.map(async id => [id, await whoName(id)])),
    jn = await Promise.all(B.jobs.map(j => whoName(j.who))),
    scenes = (TS.store.scenes || []).filter(s => (s.camp || '') === camp()),
    cal = B.last && B.last.cal;
  return HTM`<h2>${icon('u-home')}${esc(B.name || 'База партии')}</h2>\
    <div class="cb-g">${fld('', 'name', B.name, 'Название', ' placeholder="База партии"')}<label class="f">Вид<select data-cbf="|kind">${KINDS.map(
      k => `<option${k === B.kind ? ' selected' : ''}>${k}</option>`
    ).join('')}</select></label><label class="f">Сцена базы<select data-cbf="|scene"><option value="">не выбрана</option>${scenes
      .map(s => `<option value="${esc(s.id)}"${s.id === B.scene ? ' selected' : ''}>${esc(s.name)}</option>`)
      .join('')}</select></label></div>\
    <div class="row gap wrap cb-top"><label class="chk"><input type="checkbox" data-cbf="|show"${B.show ? ' checked' : ''}><span>Показывать игрокам</span></label>${
      B.scene && scenes.some(s => s.id === B.scene)
        ? `<button type="button" class="btn ghost sm" data-cb="scene|">${icon('map')}Открыть сцену</button>`
        : ''
    }<span class="sp"></span><span class="cb-sum">В казне <b>${numRu(r2(c.amount))}</b> ${esc(unit)}${plan ? ` · замыслы на <b>${numRu(plan)}</b> ${esc(unit)}` : ''} · в общем инвентаре <b>${P.stash.length}</b></span></div>\
    ${head('room', 'Постройки', 'Постройка', !add)}${B.rooms.length ? `<ul class="cb-list">${B.rooms.map(r => roomHTML(r, unit)).join('')}</ul>` : '<p class="muted small">Построек пока нет.</p>'}\
    ${
      add === 'room'
        ? HTM`<form class="cb-add" data-cbadd="room"><label class="f">Постройка<input name="name" list="cbIdeas" autocomplete="off" required></label><datalist id="cbIdeas">${IDEAS.map(
            x => `<option value="${x}">`
          ).join(
            ''
          )}</datalist><label class="f">Цена${unit ? ', ' + esc(unit) : ''}<input name="cost"${NUM}></label><label class="f">Дней<input name="days"${NUM}></label>${addBtns('Добавить')}</form>`
        : ''
    }\
    ${head('job', 'Занятия', 'Занятие')}${
      B.jobs.length
        ? `<ul class="cb-list">${B.jobs
            .map(
              (j, i) =>
                `<li class="cb-r"><div class="cb-l"><span class="cb-n"><b>${esc(jn[i])}</b><small>${esc(j.what)}</small></span><span class="cb-u">${
                  j.st === 'done'
                    ? `<input data-cbf="${j.id}|res" value="${esc(j.res || '')}" placeholder="Что вышло" aria-label="Что вышло: ${esc(j.what)}">`
                    : ''
                }</span><span class="cb-a">${j.st === 'work' ? bar(j) : '<small class="cb-ok">готово</small>'}<button type="button" class="x" data-cb="deljob|${j.id}" aria-label="Убрать занятие: ${esc(j.what)}" data-tip="Убрать">${icon('delete')}</button></span></div></li>`
            )
            .join('')}</ul>`
        : '<p class="muted small">Чем персонажи заняты, пока партия не в походе.</p>'
    }\
    ${
      add === 'job'
        ? HTM`<form class="cb-add" data-cbadd="job"><label class="f">Кто<select name="who"><option value="">Партия</option>${who
            .map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`)
            .join(
              ''
            )}</select></label><label class="f">Что делает<input name="what" autocomplete="off" required></label><label class="f">Дней<input name="days"${NUM}></label>${addBtns('Начать')}</form>`
        : ''
    }\
    <p class="muted small">${cal ? 'Сроки идут по календарю кампании.' : 'Календаря у кампании нет: сроки идут, когда на столе проходит время (пропуск, привал).'}</p>`;
}
let seq = 0;
async function draw() {
  if (!box || !box.isConnected) return;
  const n = ++seq,
    h = await html();
  if (n !== seq || !box || !box.isConnected) return;
  const body = box.querySelector('.cb-body');
  body.morphHTML = h;
  G$.Table && kit() && kit().panel && kit().panel();
}
const save = () => Party.save().then(draw);
const rec = id => {
  const B = baseOf(true);
  return id ? B.rooms.find(r => r.id === id) || B.jobs.find(j => j.id === id) : B;
};
async function onClick(e) {
  const b = e.target.closest('[data-cb]');
  if (!b) return;
  const [k, id] = b.dataset.cb.split('|'),
    B = baseOf(true),
    r = id && rec(id);
  if (k === 'add') {
    const was = add;
    add = id;
    await draw();
    const f = box && box.querySelector(add ? `[data-cbadd="${add}"] :is(input, select)` : `[data-cb="add|${was}"]`);
    if (f) f.focus();
    return;
  }
  if (k === 'open') {
    edit = edit === id ? '' : id;
    return draw();
  }
  if (k === 'scene') {
    const s = TS.store.scenes.find(x => x.id === B.scene);
    if (s && kit() && kit().goScene) {
      G$.Modal.close();
      kit().goScene(s);
    }
    return;
  }
  if (!r) return;
  if (k === 'go') {
    await sync(); // срок считается от сегодняшнего дня
    if (!start(r)) return;
    edit = '';
    if (r.st === 'done') say(B, `${r.name}: ${r.lvl > 1 ? `готов уровень ${r.lvl}` : 'построено'}`);
    return save();
  }
  if (k === 'stop') {
    stop(r);
    return save();
  }
  if (k === 'del') {
    if (r.st !== 'plan' && !(await askOk(`Убрать «${r.name}» с базы?${r.st === 'work' ? ' Оплаченное вернется в казну.' : ''}`, 'Убрать')))
      return;
    if (r.st === 'work') stop(r);
    B.rooms = B.rooms.filter(x => x !== r);
    return save();
  }
  if (k === 'deljob') {
    B.jobs = B.jobs.filter(x => x !== r);
    return save();
  }
}
function onChange(e) {
  const f = e.target.dataset.cbf;
  if (!f) return;
  const [id, k] = f.split('|'),
    r = rec(id);
  if (!r) return;
  const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value.trim();
  if (k === 'name' && id && !v) return draw();
  r[k] = k === 'cost' || k === 'days' ? pos(v) : v;
  save();
}
async function onAdd(e) {
  const f = e.target.closest('[data-cbadd]');
  if (!f) return;
  e.preventDefault();
  const B = baseOf(true),
    v = k => String((f.elements[k] || {}).value || '').trim();
  if (f.dataset.cbadd === 'room') {
    if (!v('name')) return;
    B.rooms.push({ id: uid(), name: v('name'), use: '', cost: pos(v('cost')), days: pos(v('days')), st: 'plan', lvl: 0, left: 0 });
  } else {
    if (!v('what')) return;
    await sync();
    const d = pos(v('days'));
    B.jobs.push({ id: uid(), who: v('who'), what: v('what'), days: d, left: d, st: d ? 'work' : 'done' });
  }
  const was = add;
  add = '';
  await save();
  const b = box && box.querySelector(`[data-cb="add|${was}"]`);
  if (b) b.focus();
}
async function open() {
  if (TS.player) return;
  await Party.load();
  baseOf(true);
  edit = add = '';
  // окно сменяет окно: место, куда вернется фокус, помнит Modal
  box = G$.Modal.open('<div class="cb-body"></div>', 'wide cb');
  box.addEventListener('click', onClick);
  box.addEventListener('change', onChange);
  box.addEventListener('submit', onAdd);
  if (!(await sync())) await draw();
}
// кнопка «База» у партии (table-side.js, table-panels.js)
document.addEventListener('click', e => {
  if (e.target.closest && e.target.closest('[data-tbase]')) open();
});
const CampBase = { open, sync, pub, pubHtml, baseOf, start, stop, daysRu };
reg({ CampBase: () => CampBase });
export { CampBase };
