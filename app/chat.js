import { G$, reg } from './reg.js';
import { HTM, Dice, esc, icon, rollAny, toast, askOk, ok3, roll3d6 } from './util.js';
import { partsHTML, LOC_SHORT } from './util-dice.js';
import { applyHurt, revertHurt, safeHurt, defOptions, tgtName } from './dmg-apply.js';
import { Chars, Net } from './data-io.js';
// Игровой чат, как в Foundry: лента бросков и сообщений, режим броска (открыто, только ведущему, вслепую), команды.
// Броски со всего приложения приходят событием 'vtt-roll' (util-dice.js) с видимостью vis: 'open' | 'gm' | 'blind'.
// Режим по умолчанию для новых бросков — Dice.vis (переключатель в чате). Открытые броски видит окно игроков,
// «только ведущему» — нет, «вслепую» — игроки видят, что бросок был, но не результат.
// «Только себе» (vis: 'self') — запись живет только в этом окне: в другие окна не уходит и на диск не пишется.
// Лента хранится в api.kvGet('chat-log') (последние 500 записей).
// VTT Workshop © Sardor Isakhodjaev
reg({ Chat: () => Chat });
const KEY = 'chat-log',
  MAX = 500;
const VIS = [
  ['open', 'Открыто', 'u-show', 'Бросок видят все, в том числе окно игроков'],
  ['gm', 'Только ведущему', 'u-hide', 'Бросок видит только ведущий; в окне игроков его нет'],
  ['blind', 'Вслепую', 'u-invisible', 'Игроки видят, что бросок был, но не результат'],
  [
    'self',
    'Только себе',
    'u-lock',
    'Бросок видите только вы и только в этом окне: игрокам и другим окнам он не уходит, на диск не пишется',
  ],
];
// значки режимов без надписей (решение автора 14.12.2026): глаз, ширма ведущего, закрытый глаз, замок; название — подсказкой через 2 с
const VIS_IC = {
  open: icon('u-show'),
  gm: icon('u-gm-screen'),
  blind:
    '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 10s4 6 10 6 10-6 10-6" style="fill: var(--icon-accent, currentColor); fill-opacity: var(--icon-accent-opacity, 0.35)"/><path d="M4.5 13l-2 2.5M9 15.5l-1 3M15 15.5l1 3M19.5 13l2 2.5"/></svg>',
  self: icon('u-lock'),
};
const VIS_NAME = Object.fromEntries(VIS.map(v => [v[0], v[1]]));
// команды: /r формула [подпись] и русские синонимы
const CMDS = [
  ['/r, /roll, /б', 'бросок с текущей видимостью: /r 2d6+1 атака'],
  ['/gr, /gmroll, /мр', 'бросок только ведущему: /gr 1d20+5 внимательность'],
  ['/br, /broll, /сл', 'бросок вслепую: /br 3d6 восприятие'],
  ['/sr, /sroll, /себе', 'бросок только себе: /sr 1d20+3 проверка'],
  ['/g, /гурпс', 'GURPS: 3d6 против числа: /g 12 Скрытность'],
  ['/me, /д', 'действие от имени говорящего: /me осматривает дверь'],
  ['/ooc, /вне', 'реплика вне игры'],
  ['/w, /ш', 'шепот (видит только ведущий): /w Ольга за дверью кто-то есть'],
  ['/clear, /очистить', 'очистить ленту'],
  ['/help, /помощь', 'список команд'],
];
// панель кубиков над полем ввода: щелчок добавляет кубик в набор, правый щелчок убирает один, «×» — все.
// В поле сразу собирается команда по режиму видимости (/roll, /gmroll, /broll, /sroll), бросает ее обычный разбор send()
const DICE = [4, 6, 8, 10, 12, 20, 100];
const VIS_CMD = { open: '/roll', gm: '/gmroll', blind: '/broll', self: '/sroll' };
const pool = { n: {}, mod: 0, cmd: '' };
const poolExpr = () => {
  const s = DICE.filter(d => pool.n[d] > 0)
    .map(d => pool.n[d] + 'd' + d)
    .join('+');
  return s && s + (pool.mod ? (pool.mod > 0 ? '+' : '-') + Math.abs(pool.mod) : '');
};
const poolCmd = () => (poolExpr() ? `${VIS_CMD[Dice.vis] || VIS_CMD.open} ${poolExpr()}` : '');
// грани кубиков (свои рисунки): контур по форме кубика, число граней внутри
const DIE_SHAPE = {
  4: '<polygon points="16,3 29.5,27.5 2.5,27.5"/>',
  6: '<rect x="4.5" y="4.5" width="23" height="23" rx="3.5"/>',
  8: '<polygon points="16,2 29.5,16 16,30 2.5,16"/><path class="dl" d="M2.5 16h27"/>',
  10: '<polygon points="16,2 29.5,13 16,30 2.5,13"/><path class="dl" d="M2.5 13l13.5 6 13.5-6M16 19v11"/>',
  12: '<polygon points="16,2 29.8,11.9 24.5,28.2 7.5,28.2 2.2,11.9"/><polygon class="dl" points="16,8.5 23.3,13.8 20.5,22.4 11.5,22.4 8.7,13.8"/>',
  20: '<polygon points="16,2 28.5,9 28.5,23 16,30 3.5,23 3.5,9"/><polygon class="dl" points="16,8.5 23,20.5 9,20.5"/>',
  100: '<polygon points="11,3 19.5,11.5 11,29 2.5,11.5"/><polygon points="21,3 29.5,11.5 21,29 12.5,11.5"/>',
};
const dieSvg = d => `<svg class="ch-dsvg" viewBox="0 0 32 32" aria-hidden="true">${DIE_SHAPE[d]}</svg>`;
function poolHtml() {
  const any = !!poolExpr(),
    m = pool.mod;
  return `<div class="ch-dice" role="group" aria-label="Кубики: щелчок добавляет, правый щелчок убирает"><span class="ch-dset">${DICE.map(
    d => {
      const n = pool.n[d] || 0;
      return `<button type="button" class="ch-die${n ? ' on' : ''}" data-chdie="${d}" data-tip="d${d}: щелчок — добавить, правый щелчок — убрать" aria-label="d${d}${n ? ', в наборе ' + n : ''}">${dieSvg(d)}<span class="ch-dl">d${d}</span>${n ? `<b class="ch-dn">${n}</b>` : ''}</button>`;
    }
  ).join(
    ''
  )}</span><span class="ch-dact"><span class="ch-dmod" role="group" aria-label="Модификатор"><button type="button" data-chdmod="-1" data-tip="Модификатор −1" aria-label="Модификатор минус 1">−</button><output aria-label="Модификатор">${m > 0 ? '+' + m : m < 0 ? '−' + -m : '±0'}</output><button type="button" data-chdmod="1" data-tip="Модификатор +1" aria-label="Модификатор плюс 1">+</button></span><button type="button" class="ch-dx" data-chdpool="clear" data-tip="Убрать все кубики" aria-label="Убрать все кубики"${any || m ? '' : ' disabled'}>×</button><button type="button" class="btn sm ch-droll" data-chdpool="roll" data-tip="Бросить набор с выбранной видимостью"${any ? '' : ' disabled'}>${icon('dice')}Бросить</button></span></div>`;
}
// набор изменился: панель и команда в поле (подпись после команды, набранная вручную, сохраняется)
function poolSync() {
  const el = document.getElementById('chat');
  if (!el) return;
  const box = el.querySelector('.ch-dice'),
    f = document.activeElement,
    fk =
      f &&
      f.closest &&
      f.closest('.ch-dice') &&
      (f.dataset.chdie ? `[data-chdie="${f.dataset.chdie}"]` : f.dataset.chdmod ? `[data-chdmod="${f.dataset.chdmod}"]` : '');
  if (box) box.outerHTML = poolHtml();
  if (fk) {
    const b = el.querySelector(fk);
    if (b) b.focus();
  }
  const ta = el.querySelector('[data-chin]'),
    next = poolCmd();
  if (ta) {
    const v = ta.value,
      tail = pool.cmd && v.startsWith(pool.cmd) ? v.slice(pool.cmd.length) : '';
    ta.value = next ? next + tail : tail.trim() ? tail.trim() : pool.cmd && v.startsWith(pool.cmd) ? '' : v;
    if (next && !(pool.cmd && v.startsWith(pool.cmd)) && v.trim() && v.trim() !== next) ta.value = next;
  }
  pool.cmd = next;
}
function poolReset() {
  pool.n = {};
  pool.mod = 0;
  poolSync();
  pool.cmd = '';
}
let msgs = null,
  speaker = 'Ведущий',
  open = false;
const curSpeaker = () => speaker;
async function load() {
  if (!msgs) msgs = (await api.kvGet(KEY, [])) || [];
  return msgs;
}
let saveT = 0;
function persist() {
  clearTimeout(saveT);
  // записи «только себе» на диск не попадают
  saveT = setTimeout(() => ((saveT = 0), api.kvSet(KEY, msgs.filter(m => m.vis !== 'self').slice(-MAX))), 300);
}
function flush() {
  if (!saveT || !msgs) return;
  clearTimeout(saveT);
  saveT = 0;
  return api.kvSet(KEY, msgs.filter(m => m.vis !== 'self').slice(-MAX));
}
const hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const time = t => hm(new Date(t));
// точное время по часам компьютера: сегодня — чч:мм:сс, раньше — с датой
const ago = t => {
  const d = new Date(t),
    hms = hm(d) + ':' + String(d.getSeconds()).padStart(2, '0');
  return d.toDateString() === new Date().toDateString() ? hms : d.toLocaleDateString('ru-RU') + ' ' + hms;
};
const full = t => new Date(t).toLocaleString('ru-RU');
// шапка записи: кто, когда, удалить
// цвет игрока сетевой игры (выбирает сам): точка у имени и его ник
const netCol = m => (/^#[0-9a-f]{6}$/i.test(m.netColor || '') ? m.netColor : '');
const head = (m, extra = '') =>
  `<div class="ch-h">${netCol(m) ? `<i class="ch-dot" style="background:${netCol(m)}"></i>` : ''}<b>${esc(m.who || 'Бросок')}</b>${
    m.net && m.net !== '@gm' && m.net !== 'ведущий' && m.net !== m.who
      ? `<small class="ch-net" title="Запись пришла по сети от этого игрока"${netCol(m) ? ` style="color:${netCol(m)}"` : ''}> · игрок ${esc(m.net)}</small>`
      : ''
  }${
    // бросок игрока по сети: кубики бросало его приложение (аудит 5, п. 21)
    m.kind === 'roll' && m.net && m.net !== '@gm' && m.net !== 'ведущий'
      ? `<small class="ch-netroll" title="Кубики бросило приложение игрока, а не ведущего">по сети</small>${
          m.diceBad !== undefined
            ? `<small class="ch-netbad" title="Итог броска не равен сумме граней">${icon('u-warning')}итог не сходится с кубиками (по граням ${esc(String(m.diceBad))})</small>`
            : ''
        }`
      : ''
  }${extra}<span class="ch-t" title="${esc(full(m.t))}" data-t="${esc(String(m.t))}">${ago(m.t)}</span><button type="button" class="ch-del" data-chdel="${esc(m.id)}" title="Удалить запись" aria-label="Удалить запись">×</button></div>`;
// все окна приложения (стол, лист в отдельном окне, окно игроков) видят одну ленту: запись расходится по каналу,
// сохраняет ее только окно, где она появилась
const BC = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vtt-chat') : null;
// кубики броска (partsHTML): только span с классами граней. Запись из сети приходит чужой — все прочее вырезается
function safeParts(html) {
  const tp = document.createElement('template');
  tp.innerHTML = String(html || '');
  const walk = el => {
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) continue;
      if (n.nodeType !== 1 || n.tagName !== 'SPAN') {
        n.replaceWith(document.createTextNode(n.textContent || ''));
        continue;
      }
      for (const a of [...n.attributes]) if (a.name !== 'class') n.removeAttribute(a.name);
      walk(n);
    }
  };
  walk(tp.content);
  return tp.innerHTML;
}
const KINDS = new Set(['roll', 'text', 'me', 'ooc', 'w', 'sys', 'img']);
// картинка в чате: только уменьшенная копия в data:, не больше 700 КБ
const IMG_OK = v => typeof v === 'string' && v.length < 700000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
// запись от игрока по сети: только известные поля и значения; кто писал на самом деле — в net
function fromNet(m) {
  const s = v => (v === undefined || v === null ? '' : String(v).slice(0, 2000));
  const x = {
    id: s(m.id).slice(0, 40) || undefined,
    t: Number.isFinite(+m.t) ? +m.t : Date.now(),
    kind: KINDS.has(m.kind) ? m.kind : 'text',
    vis: VIS_NAME[m.vis] ? m.vis : 'open',
    who: s(m.who).slice(0, 80),
    net: s(m.net).slice(0, 60),
  };
  if (/^#[0-9a-f]{6}$/i.test(m.netColor || '')) x.netColor = m.netColor;
  for (const k of ['title', 'expr', 'verdict', 'detail', 'text', 'to']) if (m[k] !== undefined) x[k] = s(m[k]);
  if (m.dmg !== undefined) x.dmg = s(m.dmg).slice(0, 80);
  if (m.dloc !== undefined) x.dloc = s(m.dloc).slice(0, 12);
  if (Number(m.shots) > 1) {
    x.shots = Math.min(200, Number(m.shots) || 1);
    x.hits = Math.max(0, Math.min(x.shots, Number(m.hits) || 0));
    x.rcl = Math.max(1, Number(m.rcl) || 1);
  }
  if (m.defended) x.defended = 1;
  if (Number(m.dec) > 0) x.dec = Math.min(5, Number(m.dec));
  if (m.tgt) {
    x.tgt = s(m.tgt).slice(0, 40);
    x.atk = s(m.atk).slice(0, 40);
    // дальняя атака: 1, метательная: 't' (мелкая — 'ts'); nat — естественное оружие или укол (парирование без оружия)
    x.rng = ['t', 'ts'].includes(m.rng) ? m.rng : m.rng ? 1 : 0;
    x.nat = m.nat ? 1 : 0;
  }
  if (Array.isArray(m.mods)) {
    x.base = Number(m.base) || 0;
    x.mods = m.mods.slice(0, 12).map(q => ({ n: s(q && q.n).slice(0, 40), v: Number(q && q.v) || 0 }));
  }
  if (m.hurt) x.hurt = safeHurt(m.hurt);
  if (m.hidden) x.hidden = 1;
  if (IMG_OK(m.img)) x.img = m.img;
  if (m.reveal) x.reveal = 1;
  if (m.total !== undefined) x.total = s(m.total).slice(0, 40);
  if (m.parts) x.parts = safeParts(m.parts);
  // бросок игрока: кубики бросило его приложение — итог сверяется с гранями (решение автора 14.12.2026, аудит 5, п. 21)
  if (x.kind === 'roll' && x.parts && x.total !== undefined) {
    // итог GURPS — «бросок/цель» (util-dice.js), сверяется бросок
    const sum = diceSum(x.parts, x.expr);
    if (sum !== null && Number(String(x.total).split('/')[0].trim().replace(',', '.').replace('−', '-')) !== sum) x.diceBad = sum;
  }
  if (!x.id) delete x.id;
  return x;
}
// сумма по граням броска (partsHTML в util-dice.js): кубики группы, «−» перед группой, ×N после нее, +N и −N.
// Только где итог — сумма граней: GURPS «3d6 против N» и бросок по выражению; d20 с поправкой листа не сверяется
// (поправки в гранях нет). null — не сверять
function diceSum(html, expr) {
  const e = String(expr || '');
  if (!e || e === 'd20' || (/против/.test(e) && !/^3d6 против/.test(e))) return null;
  const tp = document.createElement('template');
  tp.innerHTML = String(html || '');
  let total = 0,
    grp = 0,
    sg = 1,
    any = false;
  const end = () => ((total += sg * grp), (grp = 0), (sg = 1));
  for (const n of tp.content.querySelectorAll('span')) {
    const tx = (n.textContent || '').trim().replace('−', '-');
    if (n.classList.contains('face')) {
      if (n.classList.contains('drop')) continue;
      any = true;
      if (n.classList.contains('num')) grp += Number(tx) || 0;
      else grp += n.classList.contains('p') ? 1 : n.classList.contains('m') ? -1 : 0;
    } else if (n.classList.contains('dmod')) {
      if (tx === '-') (end(), (sg = -1));
      else if (/^×\d+$/.test(tx)) ((grp *= Number(tx.slice(1))), end());
      else if (/^[+-]\d+$/.test(tx)) (end(), (total += Number(tx)));
      else return null;
    }
  }
  end();
  return any ? total : null;
}
// скрытые имена НИП (отметка «Имя скрыто» на столе): в записи, уходящей игрокам, настоящее имя заменяется подставным
function anonize(x) {
  const sc = G$.Table && G$.Table.now && G$.Table.now().sc,
    L = ((sc && sc.tokens) || []).filter(t => t.anon && t.name && t.name.length > 1);
  if (!L.length) return x;
  const y = { ...x };
  for (const k of ['who', 'title', 'text', 'detail', 'verdict'])
    if (typeof y[k] === 'string') for (const t of L) y[k] = y[k].split(t.name).join(t.anonName || 'Неизвестный');
  return y;
}
// урон после проваленной защиты (настройка «Применять урон автоматически»): следующая запись урона снимается с цели атаки сама
let autoQ = null;
async function add(m, remote) {
  await load();
  if (m && m.net) m = fromNet(m);
  const x = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), ...m };
  // открытый позже скрытый бросок заменяет запись «??? скрыто» с тем же номером
  const was = msgs.findIndex(y => y.id === x.id);
  if (was >= 0) {
    const o = msgs[was];
    if (!x.reveal || (x.net && !(o.hidden && (o.net || '') === (x.net || '')))) return;
    delete x.hidden;
    msgs[was] = x;
    persist();
    if (open) draw(true);
    return;
  }
  msgs.push(x);
  if (msgs.length > MAX) msgs.splice(0, msgs.length - MAX);
  if (autoQ && !remote && !x.net && isHurt(x) && Date.now() - autoQ.t < 4000) {
    // очередь: каждое попадание — своя запись урона, каждая снимается с цели
    const q = autoQ,
      done = [];
    if (!(--q.n > 0)) autoQ = null;
    applyHurt(x.total, x.hurt, 'dmg', [q.tgt], done);
    x.applied = 1;
    if (done.length) x.auto = done;
  }
  if (!remote && x.vis !== 'self') {
    persist();
    if (BC) BC.postMessage(x);
    // сетевая игра: своя запись уходит ведущему или игрокам; пришедшая по сети (x.net) обратно не отправляется
    if (Net.has('chat') && !x.net) Net.send('chat', anonize(x));
  }
  if (open) append(x);
  document.dispatchEvent(new CustomEvent('vtt-chat', { detail: x }));
}
if (BC)
  BC.onmessage = e =>
    e.data && e.data.clear
      ? ((msgs = []), open && draw())
      : e.data && e.data.del
        ? delMsg(e.data.del, true)
        : e.data && e.data.id && add(e.data, true);
// запись урона: нанести по цели (T) или выбранному токену, половину или вылечить; у GURPS — часть тела и расчет по СП
const isHurt = m => m.kind === 'roll' && !m.hidden && (m.hurt || /^Урон/.test(m.title || '')) && Number.isFinite(Number(m.total));
function hurtRow(m) {
  if (!isHurt(m)) return '';
  // урон снят сам после проваленной защиты: «Вернуть» отдает хиты обратно
  const auto =
    Array.isArray(m.auto) && m.auto.length && !m.net
      ? `<div class="ch-act ch-auto"><small class="muted">${m.reverted ? 'Урон возвращен' : 'Урон нанесен сам'}</small>${
          m.reverted
            ? ''
            : `<button type="button" class="btn ghost sm" data-chrev="${esc(m.id)}" title="Вернуть цели снятые хиты">Вернуть</button>`
        }</div>`
      : '';
  const g = m.hurt && m.hurt.g && m.hurt.type,
    loc = (m.hurt && m.hurt.loc) || 'torso';
  return `<div class="ch-act ch-hurt" data-chhurt="${esc(m.id)}">${
    g
      ? `<select data-chloc="1" title="Куда попал урон: СП и множитель травмы считаются по этой части тела" aria-label="Часть тела">${LOC_SHORT.map(
          ([k, n]) => `<option value="${k}"${k === loc ? ' selected' : ''}>${n}</option>`
        ).join('')}</select>`
      : ''
  }<button type="button" class="btn sm" data-chap="dmg" title="${g ? 'Снять с цели травму: урон минус СП, умноженный по типу и части тела' : 'Снять с цели столько хитов'}. Цель — отмеченная клавишей T, иначе выбранный токен">Нанести</button><button type="button" class="btn ghost sm" data-chap="half" title="Половина урона (до расчета СП)">½</button><button type="button" class="btn ghost sm" data-chap="heal" title="Вылечить на это число">Лечить</button></div>${auto}`;
}
// поправки броска плашками (как в логе GURPS Game Aid): исходный навык, каждая поправка, новая цель
const sgn = v => (v > 0 ? '+' : '−') + Math.abs(v);
function modsRow(m) {
  if (!Array.isArray(m.mods) || !m.mods.length) return '';
  const g = /против (-?\d+)/.exec(m.expr || '');
  return `<div class="ch-mods"><span class="ch-base">${g ? 'Навык' : 'Основа'} ${esc(String(m.base))}</span>${m.mods
    .map(x => `<span class="ch-mod ${x.v < 0 ? 'neg' : 'pos'}">${sgn(x.v)} ${esc(x.n)}</span>`)
    .join('')}${g ? `<span class="ch-new">цель ${esc(g[1])}</span>` : ''}</div>`;
}
// успешная атака GURPS по цели: защиты цели кнопками; недоступные серые, причина — в подсказке
const DEFN = { dodge: 'Уклонение', parry: 'Парирование', block: 'Блок' };
function defRow(m) {
  if (m.kind !== 'roll' || !m.tgt || m.hidden || /провал/i.test(m.verdict || '') || !/против/.test(m.expr || '')) return '';
  // критическое попадание: защиты нет (так же решает атака со стола)
  if (/критическ\S* (успех|попадание)/i.test(m.verdict || ''))
    return `<div class="ch-act ch-def"><small class="muted">Критическое попадание — без защиты</small></div>`;
  const o = defOptions(m.tgt, m.atk, m.rng, m.nat, m.dec, m);
  if (!o) return '';
  // защитные опции (Basic Set, с. 375, 377): отступление — против ближнего боя, нырок — против дальнего, акробатика — с навыком
  const TA = G$.TurnAct,
    rq = TA && o.g ? TA.canRetreat(o.g, o.ch ? o.ch.data : o.g) : '',
    acro = o.ch && (o.ch.data.skills || []).some(s => /^acrobatics/i.test(s.en || s.name) && (Number(s.points) || 0) > 0),
    opt = [
      !m.rng && !rq
        ? `<label class="chk sm" title="+3 к уклонению, +1 к парированию и блоку (фехтование, Бокс, Дзюдо, Каратэ — +3 к парированию); раз за ход"><input type="checkbox" data-chopt="retreat"><span>Отступить</span></label>`
        : '',
      m.rng
        ? `<label class="chk sm" title="+3 к уклонению от дальней атаки, после — лежит"><input type="checkbox" data-chopt="drop"><span>Нырнуть</span></label>`
        : '',
      acro && !(TA && TA.ta(o.g).acro)
        ? `<label class="chk sm" title="Сначала бросок Акробатики: успех +2 к уклонению, провал −2; раз за ход"><input type="checkbox" data-chopt="acro"><span>Акробатика</span></label>`
        : '',
    ].join('');
  return `<div class="ch-act ch-def" data-chdefm="${esc(m.id)}"><small class="muted">Защита: ${esc(o.name)}</small>${Object.keys(DEFN)
    .map(k => {
      const off = o.why[k] || o.D[k] == null;
      return `<button type="button" class="btn ghost sm" data-chdef="${k}"${off ? ` disabled title="${esc(o.why[k] || 'нет')}"` : ` title="3d6 против ${o.D[k]}"`}>${DEFN[k]}${off ? '' : ' ' + o.D[k]}</button>`;
    })
    .join('')}${opt}${o.note ? `<small class="muted ch-defn">${esc(o.note)}</small>` : ''}</div>`;
}
// цвет исхода: класс записи (рамка и итог), строка вердикта со значком и словом (roll-fx.js); урон — своя плашка
const rollCls = m => {
  const RF = G$.RollFx,
    o = RF ? RF.outcome(m.verdict, m.crit) : { k: '' };
  return (o.k ? ' ch-o-' + o.k : '') + (m.hurt || (!m.verdict && /урон|damage/i.test(m.title || '')) ? ' ch-k-dmg' : '');
};
const verHtml = m => {
  const RF = G$.RollFx,
    nat = m.crit === 'n20' ? 'Натуральная 20' : m.crit === 'n1' ? 'Натуральная 1' : '';
  if (m.verdict)
    return `<div class="ch-ver ${RF ? RF.cls(m.verdict, m.crit) : /провал/i.test(m.verdict) ? 'bad' : 'ok'}">${RF ? RF.badge(m.verdict, m.crit) : ''}${esc(m.verdict)}</div>`;
  return nat && RF ? `<div class="ch-ver ${RF.cls('', m.crit)}">${RF.badge('', m.crit)}${nat}</div>` : '';
};
// карточка броска или сообщения
function card(m) {
  const vb =
    m.vis && m.vis !== 'open' && VIS_NAME[m.vis]
      ? `<span class="ch-vis ${esc(m.vis)}" title="${esc(VIS.find(v => v[0] === m.vis)[3])}">${esc(VIS_NAME[m.vis])}</span>`
      : '';
  // скрытый бросок другого участника: был, но без чисел
  if (m.kind === 'roll' && m.hidden)
    return HTM`<li class="ch-m ch-roll sec" data-chmsg="${esc(m.id)}">${head(m, vb)}<div class="ch-title">Скрытый бросок</div><div class="ch-res"><b class="ch-total">???</b></div><small class="muted">Результат видит ${m.vis === 'blind' ? 'только ведущий' : 'ведущий'}</small></li>`;
  if (m.kind === 'roll')
    return HTM`<li class="ch-m ch-roll${m.vis !== 'open' ? ' sec' : ''}${rollCls(m)}" draggable="true" data-chmsg="${esc(m.id)}" title="Перетащи на панель быстрых действий внизу стола, чтобы повторять">${head(m, vb)}\
      <div class="ch-title">${esc(m.title || '')}${
        m.tgt && (m.tgtN || tgtName(m.tgt)) ? `<span class="ch-tgt" title="Цель">→ ${esc(m.tgtN || tgtName(m.tgt))}</span>` : ''
      }</div>${modsRow(m)}\
      <div class="ch-box ch-fx ch-row">${m.expr ? `<span class="ch-expr">${esc(m.expr)}</span>` : ''}<span class="ch-faces">${m.parts || ''}</span><b class="ch-total">${esc(String(m.total))}</b></div>${verHtml(
        m
      )}${m.detail ? `<small class="muted">${esc(m.detail)}</small>` : ''}${
        // свой скрытый бросок: открыть всем (у игроков «??? скрыто» сменится результатом)
        (m.vis === 'gm' || m.vis === 'blind') && !m.net
          ? `<div class="ch-act"><button type="button" class="btn ghost sm" data-chopen="${esc(m.id)}">Открыть всем</button></div>`
          : ''
      }${
        // атака оружием: урон прямо из записи (как карточка атаки в Foundry); при провале не показывается
        // очередь: сколько попало; после успешной защиты урон не предлагается
        (m.shots > 1
          ? `<div class="ch-act small ch-burst">Очередь ${m.shots}: попаданий ${m.hits ?? 0} (отдача ${m.rcl || 1})${m.ammo ? ' · ' + esc(m.ammo) : ''}</div>`
          : m.ammo
            ? `<div class="ch-act small muted">${esc(m.ammo)}</div>`
            : '') +
        (m.defended
          ? `<div class="ch-act small muted">Цель защитилась${m.shots > 1 ? ' от всех попаданий' : ''}</div>`
          : m.dmg && !/провал/i.test(m.verdict || '') && !(m.shots > 1 && !m.hits)
            ? `<div class="ch-act"><button type="button" class="btn ghost sm" data-rolldmg="${esc(m.dmg)}" data-rollhits="${m.shots > 1 ? m.hits : 1}" data-rolldmgt="${esc(String(m.title || '').replace(/: атака$/, ''))}" data-rolldloc="${esc(m.dloc || '')}" data-rolldatk="${esc(m.atk || '')}"${m.sd ? ` data-rolldsd="${esc(m.sd)}"` : ''}>Урон ${esc(m.dmg)}${m.shots > 1 && m.hits > 1 ? ' ×' + m.hits : ''}</button></div>`
            : '')
      }${defRow(m)}${hurtRow(m)}</li>`;
  // картинка, вставленная из буфера (по мотивам chat-images)
  if (m.kind === 'img' && IMG_OK(m.img))
    return HTM`<li class="ch-m ch-img" data-chmsg="${esc(m.id)}">${head(m, vb)}<img src="${m.img}" alt="Картинка в чате" loading="lazy">${m.text ? `<div class="ch-txt">${esc(m.text)}</div>` : ''}</li>`;
  const cls = { me: 'ch-me', ooc: 'ch-ooc', w: 'ch-w', sys: 'ch-sys' }[m.kind] || '';
  const badge =
    (m.kind === 'w' ? `<span class="ch-vis gm">шепот${m.to ? ': ' + esc(m.to) : ''}</span>` : '') +
    (m.kind === 'ooc' ? '<span class="ch-vis">вне игры</span>' : '');
  return HTM`<li class="ch-m ${cls}" draggable="true" data-chmsg="${esc(m.id)}">${head(m, badge)}<div class="ch-txt">${m.kind === 'me' ? `<i>${esc(m.who)} ${esc(m.text)}</i>` : esc(m.text)}</div>${cmdBtns(m)}</li>`;
}
// кнопки системной записи (ongoing.js: «Бросок ЗД», «Пропустить»): каждая выполняет команду чата; после нажатия — итог вместо кнопок
function cmdBtns(m) {
  if (m.kind !== 'sys' || !Array.isArray(m.btns) || !m.btns.length) return '';
  if (m.btnDone) return `<div class="ch-act"><small class="muted">${esc(m.btnDone)}</small></div>`;
  return `<div class="ch-act">${m.btns
    .slice(0, 4)
    .map(
      b =>
        `<button type="button" class="btn ghost sm" data-chcmd="${esc(String(b.cmd || ''))}" data-chcmdm="${esc(m.id)}">${esc(String(b.label || ''))}</button>`
    )
    .join('')}</div>`;
}
async function speakers() {
  // игрок в сетевой игре говорит только от своего персонажа (ведущий подставит то же имя у себя)
  try {
    const st = Net.has('status') ? await Net.send('status') : null;
    if (st && st.client && st.client.on && !(st.host && st.host.on)) {
      const ch = st.client.charId && (st.client.chars || []).find(x => x.id === st.client.charId),
        me = (ch && ch.name) || st.client.name || 'Игрок';
      speaker = me;
      return [me];
    }
  } catch (e) {
    /* без сети — как обычно */
  }
  const L = [];
  try {
    (await api.charList()).forEach(c => c.name && L.push(c.name));
  } catch (e) {
    /* список персонажей недоступен — только ведущий */
  }
  return ['Ведущий', ...[...new Set(L)].sort((a, b) => a.localeCompare(b, 'ru'))];
}
let SPK = ['Ведущий'];
// высота поля ввода в точках (ручка над режимами видимости)
const IN_MIN = 44,
  IN_MAX = 420,
  IN_DEF = 64;
let inH = IN_DEF;
function panel() {
  let el = document.getElementById('chat');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'chat';
    el.className = 'chat';
    el.hidden = true;
    document.body.appendChild(el);
    // прежняя панель ушла вместе со столом (была во вкладке): чат закрыт
    open = false;
    const b = document.getElementById('chatBtn');
    if (b) b.classList.remove('on');
  }
  return el;
}
function draw(keepInput) {
  const el = panel(),
    ta = el.querySelector('[data-chin]'),
    had = keepInput && ta && document.activeElement === ta;
  let val = keepInput && ta ? ta.value : '';
  // режим видимости сменился: команда набора в поле меняется вместе с ним
  const pc = poolCmd();
  if (pool.cmd && val.startsWith(pool.cmd)) val = pc + val.slice(pool.cmd.length);
  pool.cmd = pc;
  if (!keepInput && pc) val = pc;
  const vis = Dice.vis || 'open',
    docked = el.classList.contains('ch-dock');
  el.innerHTML = HTM`<div class="ch-top"><h3>${icon('u-chat')} Чат</h3><span class="sp"></span>\
    <button type="button" class="x" data-chact="save" title="Сохранить ленту в текстовый файл" aria-label="Сохранить ленту в файл">${icon('u-download')}</button>\
    <button type="button" class="x" data-chact="clear" title="Очистить ленту" aria-label="Очистить ленту">${icon('delete')}</button>\
    ${docked ? '' : '<button type="button" class="x" data-chact="close" title="Закрыть чат" aria-label="Закрыть чат">×</button>'}</div>\
    <ul class="ch-log" role="log" aria-live="polite" aria-relevant="additions" aria-label="Лента чата">${(msgs || []).map(card).join('') || '<li class="muted small">Здесь будут броски и сообщения. Набери /помощь, чтобы увидеть команды.</li>'}</ul>\
    <div class="ch-foot" style="--ch-in-h:${inH}px"><div class="ch-grip" role="separator" aria-orientation="horizontal" tabindex="0" aria-valuenow="${inH}" aria-valuemin="${IN_MIN}" aria-valuemax="${IN_MAX}" aria-label="Высота поля ввода: тяни вверх или вниз, стрелки ↑ ↓" title="Потяни вверх — поле ввода выше, вниз — ниже. Двойной щелчок — как было"></div>\
    <div class="ch-mode"><span class="ch-mgrp" role="radiogroup" aria-label="Кто видит броски">${VIS.map(
      ([k, n, , t]) =>
        `<button type="button" role="radio" aria-checked="${vis === k}" class="ch-mb${vis === k ? ' on' : ''}" data-chvis="${k}" aria-label="${n}" data-tip="${esc(n + ': ' + t[0].toLowerCase() + t.slice(1))}">${VIS_IC[k]}</button>`
    ).join('')}</span><code class="ch-cmd" data-tip="Команда броска в этом режиме">${VIS_CMD[vis] || VIS_CMD.open}</code>\
    <select data-chspk="1" title="От чьего имени сообщение" aria-label="От чьего имени">${SPK.map(n => `<option${n === speaker ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>${poolHtml()}\
    <div class="ch-in"><textarea data-chin="1" rows="2" aria-label="Сообщение или команда" placeholder="Сообщение или команда: /r 2d6+1, /gr 1d20, /помощь. Enter — отправить, Shift+Enter — новая строка">${esc(val)}</textarea></div></div>`;
  const log = el.querySelector('.ch-log');
  log.scrollTop = log.scrollHeight;
  if (had) {
    const t = el.querySelector('[data-chin]');
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }
}
// новая запись: одна карточка в конец ленты вместо перерисовки всех 500; самые старые сверх MAX уходят сверху
function append(x) {
  const el = document.getElementById('chat'),
    log = el && el.querySelector('.ch-log');
  if (!log) return draw(true);
  log.querySelectorAll(':scope > li:not([data-chmsg])').forEach(li => li.remove());
  log.insertAdjacentHTML('beforeend', card(x));
  let n = log.children.length - msgs.length;
  while (n-- > 0 && log.firstElementChild) log.firstElementChild.remove();
  // как и при полной перерисовке, лента прокручивается к новой записи
  log.scrollTop = log.scrollHeight;
}
async function toggle(force) {
  const el = panel();
  // на столе чат живет во вкладке боковой панели: кнопка вверху открывает эту вкладку
  if (el.classList.contains('ch-dock') && el.isConnected && force === undefined) {
    document.dispatchEvent(new CustomEvent('vtt-side', { detail: 'chat' }));
    return;
  }
  open = force !== undefined ? force : el.hidden;
  el.hidden = !open;
  document.body.classList.toggle('chat-on', open);
  const b = document.getElementById('chatBtn');
  if (b) b.classList.toggle('on', open);
  if (open) {
    await load();
    SPK = await speakers();
    draw();
    const t = el.querySelector('[data-chin]');
    if (t) t.focus();
  }
}
// разбор строки чата: команда или обычное сообщение
async function send(line, who) {
  const speaker = who || curSpeaker();
  const s = line.trim();
  if (!s) return;
  const m = s.match(/^\/(\S+)\s*([\s\S]*)$/);
  if (!m) return add({ kind: 'text', who: speaker, text: s });
  const c = m[1].toLowerCase(),
    rest = m[2].trim();
  const rollCmd = vis => {
    const [, ex, label] = rest.match(/^(\S+)\s*(.*)$/) || [];
    if (!ex) return toast('Нужна формула: /r 2d6+1', 'bad');
    try {
      rollAny({ kind: 'expr', expr: ex, title: label || ex, vis, who: speaker });
    } catch (er) {
      toast('Не понял формулу: ' + er, 'bad');
    }
  };
  if (['r', 'roll', 'б', 'бросок'].includes(c)) return rollCmd(Dice.vis || 'open');
  if (['gr', 'gmr', 'gmroll', 'pr', 'мр'].includes(c)) return rollCmd('gm');
  if (['br', 'broll', 'blind', 'blindroll', 'сл'].includes(c)) return rollCmd('blind');
  if (['sr', 'sroll', 'self', 'selfroll', 'себе'].includes(c)) return rollCmd('self');
  if (['g', 'гурпс'].includes(c)) {
    const [, n, label] = rest.match(/^(-?\d+)\s*(.*)$/) || [];
    if (!n) return toast('Нужно число: /g 12 Скрытность', 'bad');
    return rollAny({ kind: 'gurps', target: Number(n), title: label || '3d6 против ' + n, vis: Dice.vis || 'open', who: speaker });
  }
  if (['me', 'em', 'emote', 'д'].includes(c)) return add({ kind: 'me', who: speaker, text: rest });
  if (['ooc', 'вне'].includes(c)) return add({ kind: 'ooc', who: speaker, text: rest });
  if (['w', 'whisper', 'ш'].includes(c)) {
    const [, to, text] = rest.match(/^(\S+)\s+([\s\S]+)$/) || [];
    if (!to) return toast('Шепот: /w Имя текст', 'bad');
    return add({ kind: 'w', who: speaker, to, text, vis: 'gm' });
  }
  if (['clear', 'очистить'].includes(c)) return clear();
  if (['help', 'помощь', '?'].includes(c))
    return add({
      kind: 'sys',
      who: 'Команды',
      text: [...CMDS.map(([k, d]) => `${k} — ${d}`), ...(G$.Commands ? G$.Commands.help() : [])].join('\n'),
    });
  // общая таблица команд стола и чата (commands.js)
  if (G$.Commands && G$.Commands.find(c)) return G$.Commands.run(s, { who: speaker });
  toast(`Нет такой команды: /${c}. Список — /помощь`, 'bad');
}
// удалить одну запись (во всех окнах)
// скрытый бросок — всем: здесь видимость «всем», по сети — та же запись с пометкой reveal
function reveal(id) {
  const m = (msgs || []).find(x => x.id === id);
  if (!m) return;
  m.vis = 'open';
  persist();
  if (BC) BC.postMessage({ ...m, reveal: 1 });
  if (Net.has('chat')) Net.send('chat', anonize({ ...m, reveal: 1 }));
  if (open) draw(true);
}
function delMsg(id, remote) {
  if (!msgs) return;
  const i = msgs.findIndex(m => m.id === id);
  if (i < 0) return;
  msgs.splice(i, 1);
  if (!remote) {
    persist();
    if (BC) BC.postMessage({ del: id });
  }
  if (open) draw(true);
}
async function clear() {
  if (!(await askOk('Очистить ленту чата? Броски и сообщения пропадут.'))) return;
  msgs = [];
  persist();
  // другие окна тоже очищают ленту, иначе их следующая запись вернула бы старую на диск
  if (BC) BC.postMessage({ clear: 1 });
  draw();
}
function textOf() {
  return (msgs || [])
    .map(m =>
      m.kind === 'roll'
        ? `[${time(m.t)}] ${m.who || 'Бросок'}${m.vis !== 'open' ? ' (' + VIS_NAME[m.vis] + ')' : ''}: ${m.title || ''} ${m.expr ? '(' + m.expr + ')' : ''} = ${m.total}${m.verdict ? ' — ' + m.verdict : ''}`
        : `[${time(m.t)}] ${m.who}${m.kind === 'w' ? ' → ' + m.to : ''}: ${m.text}`
    )
    .join('\n');
}
// броски со всего приложения
document.addEventListener('vtt-roll', e => {
  const r = e.detail || {};
  add({
    kind: 'roll',
    who: r.who || '',
    title: r.title,
    expr: r.expr,
    total: r.total,
    verdict: r.verdict,
    ...(r.crit ? { crit: r.crit } : {}),
    vis: r.vis || 'open',
    parts: r.parts ? partsHTML(r.parts) : '',
    detail: r.detail || '',
    ...(r.dmg ? { dmg: String(r.dmg).slice(0, 80) } : {}),
    ...(r.dloc ? { dloc: String(r.dloc).slice(0, 12) } : {}),
    ...(r.tgt
      ? {
          tgt: String(r.tgt).slice(0, 40),
          tgtN: String(r.tgtN || tgtName(r.tgt) || '').slice(0, 60),
          atk: String(r.atk || '').slice(0, 40),
          rng: ['t', 'ts'].includes(r.rng) ? r.rng : r.rng ? 1 : 0,
          nat: r.nat ? 1 : 0,
        }
      : {}),
    // огнестрел или луч и боевое заклинание (dmg-apply.js: защиты и травма)
    ...(r.gun ? { gun: 1 } : {}),
    ...(r.sd ? { sd: String(r.sd).slice(0, 60) } : {}),
    ...(Array.isArray(r.mods) && r.mods.length
      ? { base: Number(r.base) || 0, mods: r.mods.slice(0, 12).map(x => ({ n: String(x.n).slice(0, 40), v: Number(x.v) || 0 })) }
      : {}),
    ...(r.hurt ? { hurt: safeHurt(r.hurt) } : {}),
    // очередь: выстрелов, попаданий, отдача; расход патронов
    ...(Number(r.shots) > 1 ? { shots: Number(r.shots), hits: Number(r.hits) || 0, rcl: Number(r.rcl) || 1 } : {}),
    ...(r.ammo ? { ammo: String(r.ammo).slice(0, 80) } : {}),
    ...(Number(r.dec) > 0 ? { dec: Math.min(5, Number(r.dec)) } : {}),
  });
});
document.addEventListener('click', e => {
  // бросок защиты цели
  const db = e.target.closest('[data-chdef]');
  if (db) {
    const row = db.closest('[data-chdefm]'),
      m = row && (msgs || []).find(x => x.id === row.dataset.chdefm),
      o = m && defOptions(m.tgt, m.atk, m.rng, m.nat, m.dec, m),
      k = db.dataset.chdef;
    if (!o || o.D[k] == null || o.why[k]) return;
    // защитные опции и учет за ход
    const on = n => !!(row.querySelector(`[data-chopt="${n}"]`) || {}).checked,
      TA = G$.TurnAct,
      hh = o.ch ? o.ch.data : o.g,
      sk = n => (o.ch ? (o.ch.data.skills || []).some(s => n.test(s.en || s.name) && (Number(s.points) || 0) > 0) : false),
      bonus = [];
    let tgD = o.D[k];
    if (on('retreat')) {
      const b = k === 'dodge' ? 3 : k === 'parry' && sk(/^(boxing|judo|karate|main-gauche|rapier|saber|smallsword)/i) ? 3 : 1;
      tgD += b;
      bonus.push(`отступление +${b}`);
      if (TA) TA.count(o.g, 'retreat');
    }
    if (on('drop') && k === 'dodge') {
      tgD += 3;
      bonus.push('нырок +3, после — лежит');
      if (G$.Conds && !G$.Conds.has(hh, 'prone')) G$.Conds.add('gurps4', hh, 'prone');
    }
    if (on('acro') && k === 'dodge' && o.ch && G$.GURPS4) {
      const s = (o.ch.data.skills || []).find(x => /^acrobatics/i.test(x.en || x.name)),
        lv = s ? G$.GURPS4.skillLevel(o.ch.data, s).lvl : 0,
        r = roll3d6(),
        okA = ok3(r, lv);
      tgD += okA ? 2 : -2;
      bonus.push(`акробатика 3d6 = ${r} против ${lv}: ${okA ? '+2' : '−2'}`);
      if (TA) TA.count(o.g, 'acro');
    }
    if (TA && (k === 'parry' || k === 'block')) TA.count(o.g, k);
    if (o.ch) Chars.save(o.ch);
    // финт израсходован этой защитой (в бою по ходам — до конца хода финтовавшего, turn-act.js);
    // активная защита сбивает прицеливание защищающегося (Basic Set, с. 364)
    if (o.g && (o.feint || o.g.aimAt)) {
      if (o.feint && TA) TA.feintUse(o.g);
      else if (o.feint) delete o.g.feint;
      delete o.g.aimAt;
      if (G$.Table && G$.Table.kit && G$.Table.kit.save) G$.Table.kit.save();
    }
    rollAny({
      kind: 'gurps',
      title: `${o.name}: ${DEFN[k].toLowerCase()}`,
      target: tgD,
      tags: ['def'],
      who: o.name,
      detail: [
        o.note || '',
        bonus.join(', '),
        m.shots > 1 ? 'От очереди: успешная защита снимает одно попадание и еще по одному за каждую единицу запаса' : '',
      ]
        .filter(Boolean)
        .join('. '),
    });
    // итог защиты: успех снимает попадание (от очереди — одно и еще по одному за единицу запаса, Basic Set, с. 375)
    const cur = Dice.cur;
    // защита провалена — урон бросается и снимается с цели сам (настройка «Применять урон автоматически»)
    if (
      cur &&
      cur.res &&
      /провал/i.test((cur.log || {}).v || '') &&
      m.dmg &&
      !(m.shots > 1 && !m.hits) &&
      !(G$.Qol && G$.Qol.get('autoDmg') === false)
    ) {
      autoQ = { tgt: m.tgt, t: Date.now(), n: m.shots > 1 ? m.hits : 1 };
      // та же кнопка «Урон», что в записи атаки (обработчик бросков util-dice.js), — даже если чат сейчас закрыт
      const b = document.createElement('button');
      b.type = 'button';
      b.hidden = true;
      Object.assign(b.dataset, {
        rolldmg: m.dmg,
        rollhits: String(m.shots > 1 ? m.hits : 1),
        rolldmgt: String(m.title || '').replace(/: атака$/, ''),
        rolldloc: m.dloc || '',
        rolldatk: m.atk || '',
        ...(m.sd ? { rolldsd: m.sd } : {}),
      });
      document.body.appendChild(b);
      setTimeout(() => {
        b.click();
        b.remove();
      }, 0);
    }
    if (cur && cur.res && !/провал/i.test((cur.log || {}).v || '')) {
      const margin = Math.max(0, (Number(cur.spec.target) || 0) - cur.res.total),
        left = m.shots > 1 ? Math.max(0, (m.hits || 0) - (1 + margin)) : 0;
      if (m.shots > 1) m.hits = left;
      if (!left) m.defended = 1;
      persist();
      if (open) draw(true);
    }
    return;
  }
  const cb = e.target.closest('[data-chcmd]');
  if (cb) {
    const m = (msgs || []).find(x => x.id === cb.dataset.chcmdm);
    if (!m || m.btnDone || !G$.Commands) return;
    m.btnDone = 'Выбрано: ' + cb.textContent.trim();
    persist();
    // кнопки уходят и там, где лента не перерисовывается целиком
    const box = cb.closest('.ch-act');
    if (box) box.innerHTML = `<small class="muted">${esc(m.btnDone)}</small>`;
    if (open) draw(true);
    G$.Commands.run(cb.dataset.chcmd);
    return;
  }
  const rv = e.target.closest('[data-chrev]');
  if (rv) {
    const m = (msgs || []).find(x => x.id === rv.dataset.chrev);
    if (!m || m.reverted || !revertHurt(m.auto)) return;
    m.reverted = 1;
    persist();
    if (open) draw(true);
    return;
  }
  const ap = e.target.closest('[data-chap]');
  if (ap) {
    const row = ap.closest('[data-chhurt]'),
      m = row && (msgs || []).find(x => x.id === row.dataset.chhurt);
    if (!m) return;
    const sel = row.querySelector('[data-chloc]'),
      hurt = m.hurt ? { ...m.hurt, loc: sel ? sel.value : m.hurt.loc } : null,
      mode = ap.dataset.chap;
    // повторное нанесение того же урона — только после подтверждения (двойной щелчок не снимает хиты дважды)
    const go = () => {
      if (mode !== 'heal') {
        m.applied = (m.applied || 0) + 1;
        persist();
      }
      return applyHurt(m.total, hurt, mode);
    };
    if (mode !== 'heal' && m.applied) {
      askOk(`Этот урон уже нанесен (${m.applied} раз). Нанести еще раз?`, 'Нанести').then(ok => ok && go());
      return;
    }
    return go();
  }
  const b = e.target.closest('#chatBtn, [data-chact], [data-chvis], [data-chdel], [data-chopen]');
  if (!b) return;
  if (b.id === 'chatBtn') return toggle();
  if (b.dataset.chdel) return delMsg(b.dataset.chdel);
  if (b.dataset.chopen) return reveal(b.dataset.chopen);
  if (b.dataset.chvis) {
    Dice.vis = b.dataset.chvis;
    api.kvSet('chat-vis', Dice.vis);
    return draw(true);
  }
  const a = b.dataset.chact;
  if (a === 'close') return toggle(false);
  if (a === 'clear') return clear();
  if (a === 'save')
    return api.saveText('чат ' + new Date().toISOString().slice(0, 10) + '.txt', textOf(), G$.SaveDirs ? G$.SaveDirs.where('chat') : null);
});
document.addEventListener('change', e => {
  if (e.target.dataset && e.target.dataset.chspk) speaker = e.target.value;
});
// вставка картинки в поле чата (Ctrl+V): уменьшается до 900 точек по большей стороне и уходит записью
document.addEventListener('paste', async e => {
  const inp = e.target.closest && e.target.closest('[data-chin]');
  if (!inp) return;
  const f = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.kind === 'file' && /^image\//.test(i.type));
  if (!f) return;
  e.preventDefault();
  try {
    const bmp = await createImageBitmap(f.getAsFile()),
      k = Math.min(1, 900 / Math.max(bmp.width, bmp.height)),
      cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k);
    cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    let url = cv.toDataURL('image/webp', 0.8);
    if (!IMG_OK(url)) url = cv.toDataURL('image/jpeg', 0.7);
    if (!IMG_OK(url)) return toast('Картинка слишком большая для чата', 'bad');
    const sp = document.querySelector('[data-chspk]');
    add({ kind: 'img', who: (sp && sp.value) || 'Ведущий', img: url, vis: Dice.vis === 'self' ? 'self' : 'open' });
  } catch {
    toast('Не удалось вставить картинку', 'bad');
  }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (!t.dataset || !t.dataset.chin) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const v = t.value,
      fromPool = pool.cmd && v.startsWith(pool.cmd);
    t.value = '';
    send(v);
    if (fromPool) poolReset();
  }
});
// кубики: щелчок — еще один, правый щелчок — на один меньше; модификатор, «×» и «Бросить»
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-chdie], [data-chdmod], [data-chdpool]');
  if (!b || !b.closest('#chat')) return;
  if (b.dataset.chdie) {
    const d = b.dataset.chdie;
    pool.n[d] = Math.min(50, (pool.n[d] || 0) + 1);
  } else if (b.dataset.chdmod) pool.mod = Math.max(-99, Math.min(99, pool.mod + Number(b.dataset.chdmod)));
  else if (b.dataset.chdpool === 'clear') {
    poolReset();
    const ta = document.querySelector('#chat [data-chin]');
    if (ta) ta.focus();
    return;
  } else if (b.dataset.chdpool === 'roll') {
    const ta = document.querySelector('#chat [data-chin]'),
      v = ta && pool.cmd && ta.value.startsWith(pool.cmd) ? ta.value : pool.cmd;
    if (!v) return;
    if (ta) ta.value = '';
    send(v);
    return poolReset();
  }
  poolSync();
});
document.addEventListener('contextmenu', e => {
  const b = e.target.closest && e.target.closest('#chat [data-chdie]');
  if (!b) return;
  e.preventDefault();
  const d = b.dataset.chdie;
  if (pool.n[d] > 0) pool.n[d]--;
  poolSync();
});
// подсказка у значков чата (data-tip): только если курсор держится на значке 2 с (решение автора 14.12.2026)
let tipT = 0,
  tipEl = null,
  tipFor = null;
function tipHide() {
  clearTimeout(tipT);
  if (tipEl) tipEl.remove();
  tipEl = null;
}
document.addEventListener('pointerover', e => {
  const b = (e.target.closest && e.target.closest('#chat [data-tip]')) || null;
  if (b === tipFor) return;
  tipHide();
  tipFor = b;
  if (!b) return;
  tipT = setTimeout(() => {
    if (!b.isConnected || tipFor !== b) return;
    tipEl = document.createElement('div');
    tipEl.className = 'ch-tip';
    tipEl.setAttribute('role', 'tooltip');
    tipEl.textContent = b.dataset.tip;
    document.body.appendChild(tipEl);
    const r = b.getBoundingClientRect(),
      w = tipEl.offsetWidth,
      h = tipEl.offsetHeight;
    tipEl.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
    tipEl.style.top = (r.top - h - 6 < 4 ? r.bottom + 6 : r.top - h - 6) + 'px';
  }, 2000);
});
document.addEventListener('pointerdown', () => ((tipFor = null), tipHide()), true);
// высота поля ввода: ручка над режимами видимости тянется вверх и вниз, высота запоминается
function inSet(h, save) {
  inH = Math.round(Math.max(IN_MIN, Math.min(IN_MAX, h)));
  const f = document.querySelector('#chat .ch-foot'),
    g = f && f.querySelector('.ch-grip');
  if (f) f.style.setProperty('--ch-in-h', inH + 'px');
  if (g) g.setAttribute('aria-valuenow', inH);
  if (save) api.kvSet('chat-in-h', inH);
}
document.addEventListener('pointerdown', e => {
  const g = e.target.closest && e.target.closest('#chat .ch-grip');
  if (!g || e.button) return;
  e.preventDefault();
  const y0 = e.clientY,
    h0 = inH;
  g.setPointerCapture(e.pointerId);
  g.classList.add('on');
  const mv = ev => inSet(h0 + (y0 - ev.clientY));
  const up = () => {
    g.removeEventListener('pointermove', mv);
    g.removeEventListener('pointerup', up);
    g.removeEventListener('pointercancel', up);
    g.classList.remove('on');
    inSet(inH, true);
  };
  g.addEventListener('pointermove', mv);
  g.addEventListener('pointerup', up);
  g.addEventListener('pointercancel', up);
});
document.addEventListener('dblclick', e => {
  if (e.target.closest && e.target.closest('#chat .ch-grip')) inSet(IN_DEF, true);
});
document.addEventListener('keydown', e => {
  if (!(e.target.classList && e.target.classList.contains('ch-grip'))) return;
  const k = { ArrowUp: 16, ArrowDown: -16, PageUp: 64, PageDown: -64 }[e.key];
  if (k) (e.preventDefault(), inSet(inH + k, true));
  else if (e.key === 'Home') (e.preventDefault(), inSet(IN_DEF, true));
});
// встроить чат в чужую панель (вкладка «Чат» на столе) и вернуть обратно
async function dock(host) {
  const el = panel();
  if (el.parentElement !== host) host.appendChild(el);
  el.classList.add('ch-dock');
  el.hidden = false;
  open = true;
  const b = document.getElementById('chatBtn');
  if (b) b.classList.add('on');
  await load();
  SPK = await speakers();
  draw(true);
}
function undock() {
  const el = document.getElementById('chat');
  if (!el || !el.classList.contains('ch-dock')) return;
  el.classList.remove('ch-dock');
  document.body.appendChild(el);
  el.hidden = true;
  open = false;
  const b = document.getElementById('chatBtn');
  if (b) b.classList.remove('on');
}
// макрос: строки — команды или сообщения, как если бы их набрали в чате
async function run(text, opt = {}) {
  for (const line of String(text || '').split(/\r?\n/)) if (line.trim()) await send(line, opt.who);
}
// запись ленты как строка макроса: бросок — его формула, сообщение — его текст с командой
function macroOf(m) {
  if (!m) return '';
  if (m.kind === 'roll') {
    const g = String(m.expr || '').match(/^3d6 против (-?\d+)/);
    if (g) return `/g ${g[1]} ${m.title || ''}`.trim();
    const ex = /\d*d\d+/.test(m.expr || '') && m.expr !== 'd20' ? m.expr : '1d20';
    return `/r ${ex.replace(/\s+/g, '')} ${m.title || ''}`.trim();
  }
  const pre = { me: '/me ', ooc: '/ooc ', w: '/w ' + (m.to || '') + ' ' }[m.kind] || '';
  return pre + (m.text || '');
}
// запись ленты перетаскивается на панель быстрых действий стола
document.addEventListener('dragstart', e => {
  const li = e.target.closest && e.target.closest('[data-chmsg]');
  if (!li || !e.dataTransfer || !msgs) return;
  const m = msgs.find(x => x.id === li.dataset.chmsg);
  if (!m) return;
  const o = { kind: 'macro', name: String(m.title || m.text || 'Макрос').slice(0, 40), text: macroOf(m) };
  e.dataTransfer.setData('text/vtt-hot', JSON.stringify(o));
  e.dataTransfer.setData('text/plain', o.text);
  e.dataTransfer.effectAllowed = 'copy';
});
// режим по умолчанию — с прошлого раза
api.kvGet('chat-vis', 'open').then(v => (Dice.vis = Dice.vis || v || 'open'));
api.kvGet('chat-in-h', IN_DEF).then(v => Number(v) > 0 && inSet(Number(v)));
const Chat = {
  toggle,
  flush,
  dock,
  undock,
  run,
  macroOf,
  CMDS,
  send,
  add,
  load,
  textOf,
  reveal,
  get msgs() {
    return msgs || [];
  },
};
export { Chat };
