import { G$, reg } from './reg.js';
import { $, HTM, esc, icon, syncMark, toast, toastUndo, askOk, askText } from './util.js';
import { Morph } from './ui-morph.js';
import { Party } from './party.js';
import { bagOf, takeOut, putTo, stashPut, findIn, qtyOf } from './inv-move.js';
import { Parts } from './util.js';
import { SHARE, shareDef, playersBook } from './net-lore.js';
import { PNotes } from './party-notes.js';
// Сетевая игра (экран «Сетевая игра»): ведущий запускает игру своей кампании, игроки подключаются из своего приложения.
// Связь, туннели и хранение — в главном процессе (net-main.js); здесь — экран, события и связка с листом, столом и чатом.
// У ведущего: разрешения игрокам, партия кампании (состав, общий инвентарь) и выполнение запросов игроков к ней.
// У игрока: журнал партии — участники (щелчок по участнику — передать ему предмет), общий инвентарь, свое место в партии.
// VTT Workshop © Sardor Isakhodjaev.
reg({ Net: () => Net });

const KEY = 'vtt:net';
const pref = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch (e) {
    return {};
  }
};
const remember = o => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...pref(), ...o }));
  } catch (e) {
    /* без запоминания */
  }
};
const has = () => typeof api !== 'undefined' && !!api.netHostStart;
// разрешения игрокам: ключ, подпись, пояснение. Ключи — те же, что в net-main.js PERMS (сверка — tools/tests/unit.js)
const PERMS = [
  ['sheet', 'Лист', 'Править своего персонажа'],
  ['move', 'Свой токен', 'Двигать токен своего персонажа на столе'],
  ['party', 'Токен партии', 'Двигать токен «Партия» на столе'],
  ['loot', 'Общий инвентарь', 'Класть вещи в общий инвентарь партии и брать из него'],
  ['give', 'Передача', 'Передавать предметы другим персонажам'],
  ['look', 'Имя и картинка', 'Менять имя и картинку токена своего персонажа'],
  ['pull', 'Сдвиг экранов', 'Метка с Shift переносит взгляд ведущего и других игроков к ней'],
  [
    'dmg',
    'Урон по целям',
    'Урон и лечение по чужим токенам после атаки со стола применяются сами; иначе ведущему приходит кнопка «Применить»',
  ],
];
// цвет игрока (как в net-main.js, сверка — tools/tests/unit.js): только холодные цвета палитры приложения
const COLORS = [
  ['#2fb8ff', 'лазурный'],
  ['#34d6c8', 'бирюзовый'],
  ['#5b8cff', 'синий'],
  ['#8f7bff', 'фиалковый'],
  ['#4be08a', 'мятный'],
  ['#7fd3ff', 'небесный'],
  ['#b9a7ff', 'лавандовый'],
  ['#2ee6e6', 'циан'],
  ['#9fb6c8', 'сталь'],
  ['#e6f2ff', 'лед'],
];
const okCol = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : '');
const dot = c => (okCol(c) ? `<i class="net-dot" style="background:${c}" aria-hidden="true"></i>` : '');
// качество связи: задержка, исходящий поток и слово («хорошая», «средняя», «плохая») — цвет не единственный признак
const Q_WORD = { good: 'связь хорошая', mid: 'связь средняя', bad: 'связь плохая' };
const Q_HINT = {
  good: 'Связь хорошая.',
  mid: 'Связь средняя. Если игроки жалуются на задержки: запусти туннель Cloudflare вместо localtunnel (он обычно быстрее) или дай прямой адрес по сети или VPN.',
  bad: 'Связь плохая: большая задержка или ведущий не успевает отдавать. Попробуй туннель Cloudflare, прямой адрес по сети или VPN, закрой тяжелые окна у себя и у игрока.',
};
const qBadge = p =>
  p && (p.rtt != null || p.kbps)
    ? `<span class="net-q ${esc(p.q || 'good')}" data-tip="${esc(Q_HINT[p.q] || Q_HINT.good)}"><i aria-hidden="true"></i>${p.rtt == null ? '…' : p.rtt + ' мс'}${p.kbps != null ? ' · ' + p.kbps + ' КБ/с' : ''} · ${Q_WORD[p.q] || Q_WORD.good}</span>`
    : '';
// выбор цвета: палитра (любой цвет) и готовые варианты кружками — щелчок по кружку ставит его в палитру; name — поле формы
// цвет игрока: одна палитра (выбор любого цвета), без набора готовых кружков
const colorPick = (name, cur) =>
  `<div class="net-cols"><label class="net-cpick"><input type="color" data-netcol="${name}" value="${okCol(cur) || COLORS[0][0]}" aria-label="Твой цвет"><span>Палитра</span></label></div>`;
const colVal = name => {
  const r = root && root.querySelector(`input[data-netcol="${name}"]`);
  return r ? okCol(r.value) : '';
};
let root = null,
  st = { host: { on: false }, client: { on: false } },
  busy = '',
  cfPct = 0,
  mine = null, // у игрока: свой персонаж (для списка вещей)
  giveTo = '', // у игрока: кому сейчас передается предмет
  hostParty = null; // у ведущего: что видят игроки (состав, общий инвентарь)

async function refresh() {
  if (!has()) return;
  st = await api.netStatus();
  const C = st.client;
  if (C.on && C.charId) {
    mine = await api.charLoad(C.charId).catch(() => null);
    if (mine && G$.Sys) await G$.Sys.get(mine.system).catch(() => null);
  } else mine = null;
  if (st.host.on) await hostPartyState();
  if (st.host.on) loreTick();
  // стол ведущего: кольца цвета игрока у токенов их персонажей
  if (G$.Table && G$.Table.owners) G$.Table.owners(st.host.on ? st.host.players : []);
  draw();
  // открыто окно партии на столе — обновить и его
  if (popRoot() && G$.TablePop && st.client.on) G$.TablePop.fill(`<div class="netp-pop">${journalHtml(st.client)}</div>`);
}
const copyBtn = v => `<button type="button" class="btn ghost sm" data-netcopy="${esc(v)}">${icon('copy')}Копировать</button>`;
// приглашение одним текстом: что открыть, адрес и пароль
const invBtn = v => `<button type="button" class="btn ghost sm" data-netinv="${esc(v)}">${icon('copy')}Приглашение</button>`;
const camps = () => (G$.Lore ? G$.Lore.books().filter(b => b.kind === 'campaign') : []);

// ---------- ведущий ----------
function permChips(p, name) {
  return `<span class="net-perm">${PERMS.map(
    ([k, label, tip]) =>
      `<label class="chk small" data-tip="${esc(tip)}"><input type="checkbox" data-netperm="${k}" data-netpk="${esc(name)}"${p && p[k] ? ' checked' : ''}><span>${esc(label)}</span></label>`
  ).join('')}</span>`;
}
function hostHtml() {
  const H = st.host,
    P = pref();
  if (!H.on)
    return HTM`<section class="blk net-card" data-netpart="host"><h2>${icon('u-table')}Провести игру</h2>
      <p class="muted small">Игроки подключаются к тебе. Персонажи и кампания хранятся у тебя.</p>
      <label class="f">Кампания<select data-netf="campId"><option value="">Все персонажи</option>${camps()
        .map(b => `<option value="${esc(b.id)}"${P.campId === b.id ? ' selected' : ''}>${esc(b.name)}</option>`)
        .join('')}</select></label>
      <div class="grid2"><label class="f">Имя ведущего<input data-netf="gmName" value="${esc(P.gmName || 'Ведущий')}"></label>\
      <label class="f">Пароль игры<input data-netf="pw" type="text" value="${esc(P.pw || '')}" placeholder="без пароля — не советую"></label></div>
      <div class="f"><span>Твой цвет — подпись в чате, метки на карте. Выбери любой в палитре</span>${colorPick('gmColor', okCol(P.gmColor) || COLORS[0][0])}</div>
      <details class="net-more"><summary>Порт</summary><label class="f">Порт<input data-netf="port" type="number" min="1024" max="65535" value="${esc(P.port || 30777)}"></label>\
      <p class="muted small">Обычно менять не нужно. Для прямого подключения через интернет этот порт пробрасывают на роутере.</p></details>
      <div class="row gap"><button type="button" class="btn" data-net="host"${busy ? ' disabled' : ''}>${icon('u-play')}Запустить игру</button>\
      <button type="button" class="btn ghost" data-net="prep">Подготовка</button></div></section>`;
  const t = H.tunnel,
    camp = H.campId && camps().find(b => b.id === H.campId),
    def = (H.perms && H.perms.def) || {},
    hp = hostParty || { members: [], stash: [] };
  return HTM`<section class="blk net-card on" data-netpart="host"><h2>${icon('u-table')}Игра идет${camp ? ': ' + esc(camp.name) : ''}</h2>
    <div class="row gap"><button type="button" class="btn" data-net="table">${icon('u-table')}Открыть стол${camp ? ' кампании' : ''}</button>\
    <button type="button" class="btn ghost" data-net="stop">Закончить игру</button></div>
    <p class="muted small">Дай игрокам адрес и пароль. Они подключаются через «Сетевая игра» → «Подключиться к игре».</p>
    <h3>Способ 1. Без белого IP — через интернет</h3>
    ${
      t && t.url
        ? HTM`<div class="net-addr"><code>${esc(t.url)}</code>${copyBtn(t.url)}${invBtn(t.url)}<button type="button" class="btn ghost sm" data-net="tunoff">Выключить</button></div>\
          <p class="muted small">Ссылка работает, пока игра идет. При следующем запуске она будет новой.</p>`
        : HTM`<div class="row gap wrap">\
          <button type="button" class="btn sm" data-nettun="cloudflare"${busy ? ' disabled' : ''}>Cloudflare (рекомендую)</button>\
          <button type="button" class="btn ghost sm" data-nettun="localtunnel"${busy ? ' disabled' : ''}>localtunnel (запасной)</button>\
          <button type="button" class="btn ghost sm" data-nettun="ngrok"${busy ? ' disabled' : ''}>ngrok</button></div>\
          ${busy ? `<p class="muted small net-busy" role="status">${esc(busy)}${cfPct ? ` ${cfPct}%` : ''}</p>` : '<p class="muted small">Работает за любым роутером: игроки подключаются по ссылке.</p>'}`
    }
    <h3>Способ 2. Напрямую — локальная сеть, VPN или белый IP</h3>
    ${(H.lan || []).map(ip => `<div class="net-addr"><code>${esc(ip)}:${H.port}</code>${copyBtn(ip + ':' + H.port)}${invBtn(ip + ':' + H.port)}</div>`).join('') || '<p class="muted small">Сетевых адресов не найдено.</p>'}
    <p class="muted small">Подходит, если вы с игроками в одной сети или VPN, либо порт ${H.port} открыт на роутере.</p>
    </section>
    <section class="blk net-card on" data-netpart="players"><h2>${icon('u-party')}За столом</h2>
    <h3>Игроки <small class="muted">${(H.players || []).length}</small></h3>
    ${
      (H.players || []).length
        ? `<ul class="net-pl">${H.players
            .map(
              p =>
                HTM`<li><div class="net-pl-h">${dot(p.color)}<b>${esc(p.name)}</b><span class="muted">${p.charName ? esc(p.charName) : 'выбирает персонажа'}</span>${qBadge(p)}\
                  ${p.own ? `<button type="button" class="btn ghost sm" data-netpreset="${esc(p.pkey || p.name)}">Как у всех</button>` : ''}\
                  <button type="button" class="x" data-netkick="${esc(p.id)}" data-tip="Отключить игрока" aria-label="Отключить игрока">×</button></div>${permChips(p.perms, p.pkey || p.name)}</li>`
            )
            .join('')}</ul>`
        : '<p class="muted small">Пока никто не подключился.</p>'
    }
    ${st.host.campId ? shareHtml() : '<p class="muted small">Лор и хроника уходят игрокам, когда игра запущена для кампании.</p>'}
    <details class="net-more"><summary>Разрешения для всех игроков</summary>${permChips(def, '')}\
    <p class="muted small">Галочки у игрока выше меняют разрешения только ему. Разрешения запоминаются до следующей игры.</p></details>
    <h3>Партия</h3>
    <p class="small">${hp.members.length ? hp.members.map(m => (G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco({ system: m.system, peek: { acls: m.acls } }) : '') + esc(m.name)).join(', ') : '<span class="muted">В партии пока никого.</span>'}</p>
    <p class="muted small">Общий инвентарь: ${hp.stash.length ? hp.stash.map(x => esc(x.name) + (x.qty > 1 ? ' ×' + x.qty : '')).join(', ') : 'пусто'}. Положить, взять и убрать участника можно на столе — у токена «Партия».</p></section>`;
}
// что видят игроки: участники партии по именам и общий инвентарь (без лишних полей предметов)
async function hostPartyState() {
  await Party.load();
  const p = Party.of(st.host.campId || ''),
    members = (
      await Promise.all(
        p.members.map(id =>
          api.charLoad(id).then(
            c => (c ? { id, name: c.name || 'Без имени', system: c.system, acls: ((c.data || {}).origin || {}).cls || '' } : null),
            () => null
          )
        )
      )
    ).filter(Boolean);
  hostParty = {
    camp: st.host.campId || '',
    members,
    stash: p.stash.map((e, k) => ({ k, name: e.it.name || 'Предмет', qty: qtyOf(e.it), by: e.by || '', sys: e.sys })),
  };
  return hostParty;
}
// лор и хроника кампании для игроков: окно ведущего собирает копию раз в 5 секунд (и сразу при перемене галочек);
// главный процесс рассылает ее, только если она поменялась
let loreT = null;
const shareOf = () => ({ ...shareDef(), ...(pref().share || {}) });
async function loreTick() {
  if (!st.host.on || !st.host.campId || !api.netLore) return;
  if (!loreT) loreT = setInterval(loreTick, 5000);
  const db = await Parts.load('lore', 'books').catch(() => null),
    B = db && (db.books || []).find(b => b.id === st.host.campId);
  if (!B) return;
  const pcs = (await api.charList())
    .filter(c => !c.net && (c.campId === B.id || (!c.campId && c.campaign === B.name)))
    .map(c => ({ id: c.id, name: c.name || 'Без имени' }));
  api.netLore(playersBook(B, shareOf(), pcs, B.parent ? (db.books || []).find(b => b.id === B.parent) : null));
  notesTick();
}
// записки партии (party-notes.js): из книги кампании в памяти окна ведущего — главный процесс раздает каждому видимое
async function notesTick() {
  if (!st.host.on || !st.host.campId || !api.netNotes || !G$.Lore) return;
  await G$.Lore.ensure();
  const B = G$.Lore.book(st.host.campId);
  api.netNotes(B ? PNotes.forNet(B) : []);
}
PNotes.onTick(notesTick);
function shareHtml() {
  const S = shareOf();
  return HTM`<details class="net-more"><summary>Лор и хроника для игроков</summary>    <p class="muted small">Отмеченное получат игроки. Записи «только ведущему» и закрытые секреты им не уходят.</p>    <span class="net-perm">${SHARE.map(([k, n]) => `<label class="chk small"><input type="checkbox" data-netshare="${k}"${S[k] ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('')}</span></details>`;
}
let partyT = null;
const fromSeen = {};
const loreSeen = new Set();
// у игрока: номера сессий, у которых в новой копии от ведущего появились или поменялись итоги (по сравнению с сохраненной копией).
// Первая копия кампании — без списка: о ней говорит сообщение «Лор и хроника получены»
function sessNews(nb) {
  const old = G$.Lore && G$.Lore.book ? G$.Lore.book(nb.id) : null;
  if (!old || !old.net) return [];
  const was = new Map(((old.chron && old.chron.sess) || []).map(x => [x.id, x.html || ''])),
    txt = h =>
      String(h || '')
        .replace(/<p><\/p>/g, '')
        .trim();
  return ((nb.chron && nb.chron.sess) || [])
    .filter(x => x.status === 'played' && txt(x.html) && txt(x.html) !== txt(was.get(x.id)))
    .map(x => x.n)
    .sort((a, b) => a - b);
}
// ведущий закончил игру: идущая сессия хроники становится сыгранной (время прибавляется, как у «Закончить сессию»),
// потом открывается черновик итогов. Нет идущей — берется последняя запланированная. Сохраненные итоги (без поля
// «Заметки ведущего») уйдут игрокам вместе с хроникой при их следующем входе в игру (net-lore.js, раздел «Сессии и итоги»)
async function endSession(campId) {
  if (!G$.Lore || !G$.Recap) return;
  await G$.Lore.ensure();
  const B = G$.Lore.book(campId);
  if (!B) return;
  const S = (B.chron && B.chron.sess) || [],
    byN = (a, b) => (b.n || 0) - (a.n || 0),
    x = S.find(y => y.status === 'playing') || S.filter(y => y.status === 'planned').sort(byN)[0] || null,
    since = (x && x.t0) || 0;
  if (x) {
    if (x.t0) x.min = (x.min || 0) + (Date.now() - x.t0) / 60000;
    x.t0 = null;
    x.status = 'played';
    G$.Lore.save();
    await G$.Lore.flush();
  }
  return G$.Recap.open({ dataset: { book: B.id, sess: x ? x.id : '__new', since: since || '' } });
}
// ведущий запустил игру: ближайшая запланированная сессия хроники становится идущей (с отметкой времени начала),
// чтобы «Закончить игру» посчитал время. Уже идущая сессия (игра продолжается после вылета) только получает время начала.
// Возвращает номер сессии или 0, если в хронике нечего отмечать
async function startSession(campId) {
  if (!G$.Lore) return 0;
  try {
    await G$.Lore.ensure();
    const B = G$.Lore.book(campId),
      S = (B && B.chron && B.chron.sess) || [],
      x = S.find(y => y.status === 'playing') || S.filter(y => y.status === 'planned').sort((a, b) => (a.n || 0) - (b.n || 0))[0];
    if (!x) return 0;
    x.status = 'playing';
    if (!x.t0) x.t0 = Date.now();
    G$.Lore.save();
    return x.n || 0;
  } catch (e) {
    console.error(e);
    return 0;
  }
}
// партия поменялась (стол ведущего или запрос игрока): игрокам — новое состояние
function partyChanged() {
  if (!st.host.on) return;
  clearTimeout(partyT);
  partyT = setTimeout(async () => {
    api.netParty(await hostPartyState());
    draw();
  }, 50);
}
// персонаж поменялся у ведущего на диске: открытый лист и стол берут новую версию
async function freshChar(id) {
  await reloadChar(id);
  const S = G$.state,
    c = S && S.char && S.char.id === id ? S.char : await api.charLoad(id);
  if (c) document.dispatchEvent(new CustomEvent('vtt-char', { detail: { id, char: c } }));
}
const say = text => G$.Chat && G$.Chat.add({ kind: 'sys', who: 'Партия', text });
// запросы игроков выполняются строго по очереди: два «взять» одной вещи не выдадут ее дважды
let reqChain = Promise.resolve();
const onReq = e =>
  (reqChain = reqChain
    .then(() => doReq(e))
    .catch(err => {
      // сбой у ведущего: игрок получает ответ сразу, а не ждет
      console.error(err);
      api.netReply({ cid: e.cid, rid: e.rid, ok: false, text: 'У ведущего не получилось выполнить запрос — попробуй еще раз' });
    }));
async function doReq(e) {
  const reply = (ok, text) => api.netReply({ cid: e.cid, rid: e.rid, ok, text });
  // записка партии: персонаж не нужен; ответ — с кодом и номером версии
  if (e.op === 'note')
    return PNotes.apply(e, st.host.campId, (ok, text, more = {}) => api.netReply({ cid: e.cid, rid: e.rid, ok, text, ...more }));
  // отложенное сохранение открытого листа ведущего записало бы старую сумку поверх выполненного запроса
  if (typeof G$.flushAll === 'function') await G$.flushAll();
  if (Party.reload) await Party.reload();
  const S0 = G$.state,
    busyIds = [e.from, e.to].filter(Boolean);
  if (G$.Sheet && G$.Sheet.editing && G$.Sheet.editing() && S0 && S0.char && busyIds.includes(S0.char.id))
    return reply(false, 'Ведущий сейчас правит лист этого персонажа — попробуй чуть позже');
  await Party.load();
  const P = Party.of(st.host.campId || ''),
    me = await api.charLoad(e.from);
  if (!me) return reply(false, 'Персонаж не найден у ведущего');
  await G$.Sys.get(me.system);
  const qty = (have, want) => Math.max(1, Math.min(have, Number(want) || 1));
  if (e.op === 'join' || e.op === 'quit') {
    const at = P.members.indexOf(me.id);
    if (e.op === 'join' && at < 0) P.members.push(me.id);
    if (e.op === 'quit' && at >= 0) P.members.splice(at, 1);
    const text = e.op === 'join' ? 'Ты в партии' : 'Ты вышел из партии';
    await Party.reqTx(e, [], text);
    say(`${me.name} ${e.op === 'join' ? 'вступает в партию' : 'выходит из партии'}`);
    return reply(true, text);
  }
  if (e.op === 'put') {
    const bag = bagOf(me),
      i = findIn(bag, Number(e.idx), e.name);
    if (i < 0) return reply(false, 'Предмет не найден: лист успел поменяться, попробуй еще раз');
    const copy = takeOut(bag, i, e.n);
    stashPut(P.stash, copy, me.system, me.name);
    // партия и персонаж — одной операцией: после сбоя вещь не окажется у обоих (внешний аудит 2, п. 1)
    await Party.reqTx(e, [{ char: me }], 'Положено в общий инвентарь');
    freshChar(me.id);
    say(`${me.name} кладет в общий инвентарь: ${copy.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`);
    return reply(true, 'Положено в общий инвентарь');
  }
  if (e.op === 'take') {
    let k = Number(e.k);
    if (!P.stash[k] || (e.name && P.stash[k].it.name !== e.name)) k = P.stash.findIndex(x => x.it.name === e.name);
    const ent = P.stash[k];
    if (!ent) return reply(false, 'Этой вещи уже нет в общем инвентаре');
    const n = qty(qtyOf(ent.it), e.n);
    if (!(await putTo(me, { ...ent.it, qty: n }, ent.sys))) return reply(false, 'Вещь из другой системы: попроси ведущего');
    if (n >= qtyOf(ent.it)) P.stash.splice(P.stash.indexOf(ent), 1);
    else ent.it.qty = qtyOf(ent.it) - n;
    await Party.reqTx(e, [{ char: me }], 'Взято');
    freshChar(me.id);
    say(`${me.name} берет из общего инвентаря: ${ent.it.name || 'предмет'}${n > 1 ? ' ×' + n : ''}`);
    return reply(true, 'Взято');
  }
  if (e.op === 'give') {
    const taken = (st.host.players || []).map(p => p.charId);
    if (!e.to || e.to === me.id || !(P.members.includes(e.to) || taken.includes(e.to)))
      return reply(false, 'Передать можно участнику партии или персонажу другого игрока');
    const to = await api.charLoad(e.to);
    if (!to) return reply(false, 'Получатель не найден');
    await G$.Sys.get(to.system);
    const bag = bagOf(me),
      i = findIn(bag, Number(e.idx), e.name);
    if (i < 0) return reply(false, 'Предмет не найден: лист успел поменяться, попробуй еще раз');
    const copy = takeOut(bag, i, e.n);
    if (!(await putTo(to, copy, me.system))) return reply(false, 'Получатель из другой системы: такую вещь не перенести');
    // получатель и отправитель — одной операцией
    await api.dataTx([{ char: to }, { char: me }], { rid: e.rid, ok: true, text: `Передано: ${to.name}` });
    freshChar(me.id);
    freshChar(to.id);
    say(`${me.name} → ${to.name}: ${copy.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`);
    return reply(true, `Передано: ${to.name}`);
  }
  return reply(false, 'Неизвестный запрос');
}

// ---------- игрок ----------
function journalHtml(C) {
  const p = C.party,
    P = C.perms || {},
    bag = mine ? bagOf(mine) : [],
    inParty = p && (p.members || []).some(m => m.id === C.charId),
    others = new Map();
  // кому можно передать: участники партии и персонажи других игроков
  for (const m of (p && p.members) || [])
    if (m.id !== C.charId) others.set(m.id, { id: m.id, name: m.name, player: m.player || '', member: true });
  for (const x of C.players || [])
    if (x.charId && x.charId !== C.charId && !others.has(x.charId))
      others.set(x.charId, { id: x.charId, name: x.charName, player: x.name, color: x.color });
  const items = bag
    .map(
      (x, i) =>
        `<option value="${i}" data-n="${esc(x.name || '')}">${esc(x.name || 'Предмет')}${qtyOf(x) > 1 ? ' ×' + qtyOf(x) : ''}</option>`
    )
    .join('');
  const giveForm = id =>
    HTM`<div class="net-give">${
      bag.length
        ? HTM`<select data-netgi="1">${items}</select><input type="number" min="1" value="1" data-netgn="1" data-tip="Сколько" aria-label="Сколько">\
          <button type="button" class="btn sm" data-netgive="${esc(id)}">Передать</button>`
        : '<span class="muted small">У тебя нет вещей.</span>'
    }<button type="button" class="btn ghost sm" data-netgto="">Отмена</button></div>`;
  return HTM`<section class="blk net-card on" data-netpart="join"><h2>${icon('u-party-overview')}Журнал партии</h2>\
    <div class="net-me"><span>${mine ? esc(mine.name || 'Твой персонаж') : 'Твой персонаж'} — ${inParty ? 'в партии' : 'не в партии'}</span>\
    <button type="button" class="btn ghost sm" data-netreq="${inParty ? 'quit' : 'join'}">${inParty ? 'Выйти из партии' : 'Вступить в партию'}</button></div>
    ${
      others.size
        ? HTM`<ul class="net-jr">${[...others.values()]
            .map(
              o =>
                HTM`<li${giveTo === o.id ? ' class="on"' : ''}><button type="button" class="net-jr-n" data-netgto="${esc(o.id)}"${P.give ? '' : ' disabled'} data-tip="${P.give ? 'Передать предмет' : 'Ведущий не разрешил передачу'}">\
                  <b>${dot(o.color)}${esc(o.name)}</b><small class="muted">${o.player ? 'игрок ' + esc(o.player) : 'без игрока'}${o.member ? ' · в партии' : ''}</small></button>${giveTo === o.id ? giveForm(o.id) : ''}</li>`
            )
            .join('')}</ul><p class="muted small">Щелчок по персонажу — передать ему предмет.</p>`
        : '<p class="muted small">Других персонажей пока нет: когда подключатся игроки или кто-то вступит в партию, они появятся здесь.</p>'
    }
    <h4>${icon('u-party-stash')}Общий инвентарь <small class="muted">${p ? p.stash.length : 0}</small></h4>
    ${
      p && p.stash.length
        ? HTM`<ul class="tb-loot">${p.stash
            .map(
              x =>
                HTM`<li><span>${esc(x.name)} <small class="muted">×${x.qty}${x.by ? ' · положил ' + esc(x.by) : ''}</small></span>\
                  ${P.loot ? `<button type="button" class="btn ghost sm" data-nettake="${x.k}" data-n="${esc(x.name)}" data-q="${x.qty}">Взять</button>` : ''}</li>`
            )
            .join('')}</ul>`
        : '<p class="muted small">Здесь появится общий лут, который никто не взял себе.</p>'
    }
    ${
      P.loot && bag.length
        ? HTM`<div class="row gap net-put"><select data-netpi="1">${items}</select><input type="number" min="1" value="1" data-netpn="1" data-tip="Сколько" aria-label="Сколько">\
          <button type="button" class="btn ghost sm" data-netput="1">Положить</button></div>`
        : ''
    }
    ${P.loot ? '' : '<p class="muted small">Ведущий не разрешил брать и класть в общий инвентарь.</p>'}</section>`;
}
function clientHtml() {
  const C = st.client,
    P = pref();
  if (!C.on)
    return HTM`<section class="blk net-card" data-netpart="join"><h2>${icon('u-party')}Подключиться к игре</h2>
      <p class="muted small">Ты игрок: введи ссылку или адрес, который дал ведущий, и пароль игры.</p>
      <label class="f">Ссылка или адрес ведущего<input data-netf="url" value="${esc(P.url || '')}" placeholder="https://….trycloudflare.com или 192.168.1.5:30777"></label>
      <div class="grid2"><label class="f">Твое имя<input data-netf="name" value="${esc(P.name || '')}" placeholder="как тебя зовут за столом"></label>\
      <label class="f">Пароль игры<input data-netf="cpw" type="password" value=""></label></div>
      <div class="f"><span>Твой цвет — подпись в чате, метки на карте, кольцо у токена. Выбери любой в палитре</span>${colorPick('color', okCol(P.color) || COLORS[1][0])}</div>
      <div class="row gap"><button type="button" class="btn" data-net="join"${busy ? ' disabled' : ''}>${icon('u-play')}Подключиться</button></div></section>`;
  const me = C.charId && (C.chars || []).find(x => x.id === C.charId),
    live = C.live,
    perms = C.perms || {},
    off = PERMS.filter(([k]) => !perms[k]).map(x => x[2].charAt(0).toLowerCase() + x[2].slice(1));
  return HTM`<section class="blk net-card on" data-netpart="join"><h2>${icon('u-party')}В игре</h2>
    <p class="net-state ${live ? 'ok' : 'bad'}">${
      live
        ? 'Связь есть' + (C.unsent ? ' · правки отправляются…' : '')
        : 'Нет связи — переподключаюсь сам. Правки листа сохранятся и уйдут ведущему, когда связь вернется.'
    }</p>
    <p class="muted small">Ведущий — ${dot(C.gmColor)}${esc(C.gm || 'без имени')}, ты — ${dot(C.color)}${esc(C.name)}. Адрес: ${esc(C.url)}</p>
    ${live ? `<p class="small">${qBadge((C.players || []).find(p => p.name === C.name))}</p>` : ''}
    <details class="net-more"><summary>Ник и цвет</summary><div class="net-me-ed"><label class="f">Ник<input data-netf="myname" value="${esc(C.name || '')}" maxlength="40"></label>      <button type="button" class="btn sm" data-net="me"${live ? '' : ' disabled'}>Сохранить</button></div>${colorPick('mycolor', okCol(C.color))}      <p class="muted small">Ник и цвет видят ведущий и другие игроки. Метку на карте ставит двойной щелчок или Ctrl+щелчок в окне стола.</p></details>
    ${
      me
        ? HTM`<p>Твой персонаж: <b>${esc(me.name)}</b>. ${perms.sheet === false ? 'Ведущий закрыл правку листа: смотреть можно, менять — нет.' : 'Правки листа сразу уходят ведущему; его правки приходят сюда.'}</p>\
          <div class="row gap"><button type="button" class="btn" data-net="sheet">${icon('sheet')}Открыть лист</button>\
          <button type="button" class="btn ghost" data-net="tablewin">${icon('u-table')}Окно стола</button>\
          <button type="button" class="btn ghost" data-net="unpick">Сменить персонажа</button></div>\
          ${off.length ? `<p class="muted small">Ведущий не разрешил: ${esc(off.join('; '))}.</p>` : ''}\
          `
        : HTM`<h3>Выбери персонажа</h3><ul class="net-ch">${(C.chars || [])
            .filter(x => !x.limited)
            .map(
              x =>
                HTM`<li><button type="button" class="btn ghost" data-netpick="${esc(x.id)}"${x.taken ? ' disabled' : ''}>${esc(x.name)}${
                  x.taken ? `<small class="muted"> — взял ${esc(x.taken)}</small>` : ''
                }</button></li>`
            )
            .join(
              ''
            )}</ul>${(C.chars || []).filter(x => !x.limited).length ? '' : '<p class="muted small">У ведущего нет персонажей для этой игры — попроси его создать или добавить тебя в кампанию.</p>'}`
    }
    <div class="row gap"><button type="button" class="btn ghost sm" data-net="leave">Отключиться</button></div></section>${me ? journalHtml(C) : ''}`;
}
function draw() {
  if (!root || !root.isConnected) return;
  if (!has()) {
    root.innerHTML =
      '<section class="blk"><h2>Сетевая игра</h2><p class="muted">Сетевая игра работает в приложении для Windows, а не в браузере.</p></section>';
    return;
  }
  // во время ввода в поле экран не перерисовывается (событие сети не сбивает набор)
  const a = document.activeElement;
  if (a && root.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) {
    a.addEventListener('blur', draw, { once: true });
    return;
  }
  // в игре — только своя роль: ведущему не нужен вход игрока, игроку — запуск своей игры
  const C = st.client,
    H = st.host,
    cards = H.on ? hostHtml() : C.on ? clientHtml() : hostHtml() + clientHtml();
  // часть экрана из общего меню (app-menu.js, подразделы «Сети»): «Провести игру», «Подключиться», «Игроки» —
  // показывается только она (решение автора 13.12.2026); без части и в «Старом интерфейсе» — весь экран, как раньше
  const S = G$.state,
    part = S && S.view === 'net' && G$.Qol && !G$.Qol.get('oldUi') ? S.netPart || '' : '',
    // у выбранной части нет своей панели в нынешнем положении игры — пояснение, что делать
    miss =
      part === 'players' && !H.on
        ? HTM`<section class="blk net-card" data-netpart="players"><h2>${icon('u-party')}Игроки</h2>          <p class="muted small">Здесь будут игроки за столом и их разрешения, когда ты запустишь игру: «Сеть» → «Провести игру».</p></section>`
        : part === 'join' && H.on
          ? HTM`<section class="blk net-card" data-netpart="join"><h2>${icon('u-party')}Подключиться к игре</h2>            <p class="muted small">Ты сейчас ведешь свою игру. Чтобы подключиться к игре другого ведущего, сначала закончи свою: «Сеть» → «Провести игру» → «Закончить игру».</p></section>`
          : part === 'host' && C.on && !H.on
            ? HTM`<section class="blk net-card" data-netpart="host"><h2>${icon('u-table')}Провести игру</h2>              <p class="muted small">Ты подключен к игре другого ведущего. Чтобы провести свою, сначала отключись: «Сеть» → «Подключиться» → «Отключиться».</p></section>`
            : '';
  // раскрытые разделы остаются раскрытыми после перерисовки (события сети перерисовывают экран)
  const open = new Set([...root.querySelectorAll('details[open] > summary')].map(x => x.textContent));
  // переключатель частей экрана — на самом экране (в виде «Б» и без полосы разделов иначе не перейти к другой части)
  const PARTS = [
      ['', 'Все'],
      ['host', 'Провести игру'],
      ['join', 'Подключиться'],
      ['players', 'Игроки'],
    ],
    tabs =
      S && S.view === 'net' && G$.Qol && !G$.Qol.get('oldUi') && !(C.on && !H.on && !part)
        ? `<div class="net-parts" role="tablist" aria-label="Части экрана сетевой игры">${PARTS.map(
            ([k, n]) =>
              `<button type="button" class="tab${k === part ? ' on' : ''}" role="tab" data-netgo="${k}" aria-selected="${k === part}" tabindex="${k === part ? 0 : -1}">${n}</button>`
          ).join('')}</div>`
        : '';
  Morph.html(
    root,
    HTM`${tabs}<div class="net"${part ? ` data-part="${part}"` : ''}>${cards}${miss}
    <section class="blk net-help"><h3>Как это работает</h3><ul class="small">
      <li>Ведущий выбирает кампанию и запускает игру. Персонажи кампании и партия хранятся у него.</li>
      <li>Игрок подключается по ссылке, выбирает своего персонажа и играет в своем приложении: лист, броски, чат — все как обычно.</li>
      <li>Правки персонажа расходятся в обе стороны сразу. Если обе стороны поменяли лист одновременно, остается версия ведущего — у игрока ничего не раздваивается.</li>
      <li>Связь пропала — приложение переподключается само, правки игрока уходят после восстановления.</li>
      <li>Партия: игроки сами вступают в нее, кладут и берут общий лут, передают вещи друг другу. Что можно — решает ведущий галочками у игрока.</li>
      <li>Без белого IP — «Cloudflare» или «localtunnel». Программа Cloudflare (cloudflared) скачивается один раз с официальной страницы Cloudflare на GitHub по кнопке.</li>
    </ul></section></div>`
  );
  for (const d of root.querySelectorAll('details')) if (open.has((d.querySelector(':scope > summary') || {}).textContent)) d.open = true;
}
const val = k => ($(`[data-netf="${k}"]`, root) || {}).value || '';
// выбранный предмет в списке: номер и название (по названию ведущий найдет вещь, если список успел сдвинуться)
// игрок: окно партии у токена партии на столе (тот же журнал: состав, общий инвентарь, взять и положить)
const popRoot = () => document.querySelector('.netp-pop');
const scope = () => popRoot() || root;
async function partyPop(at) {
  if (!st || !st.client || !st.client.on) {
    st = await api.netStatus();
    if (!st.client.on) return false;
  }
  await refresh();
  const P = G$.TablePop;
  if (!P) return false;
  const box = P.open(at, `<div class="netp-pop">${journalHtml(st.client)}</div>`, { title: 'Партия', id: 'netparty', cls: 'ti-pop' });
  if (box) box.addEventListener('click', onClick);
  return true;
}
const pickItem = sel => {
  const s = $(sel, scope()),
    o = s && s.selectedOptions[0];
  return o ? { idx: Number(s.value), name: o.dataset.n || '' } : null;
};
async function req(q, okText) {
  const text = await api.netReq(q);
  toast(text || okText || 'Готово');
}
async function onClick(e) {
  const b = e.target.closest('button');
  if (!b || !((root && root.contains(b)) || b.closest('.netp-pop'))) return;
  const ds = b.dataset;
  try {
    // готовый вариант цвета — в палитру
    if (ds.netsw) {
      const [nm, c] = ds.netsw.split('|'),
        inp = root.querySelector(`input[data-netcol="${nm}"]`);
      if (inp) inp.value = c;
      b.parentElement.querySelectorAll('.net-csw').forEach(x => x.classList.toggle('on', x === b));
      return;
    }
    if (ds.netcopy) {
      await navigator.clipboard.writeText(ds.netcopy);
      return toast('Скопировано: ' + ds.netcopy);
    }
    if (ds.netinv) {
      const pw = pref().pw;
      await navigator.clipboard.writeText(
        `Игра в VTT Workshop. Открой «Сетевая игра» → «Подключиться к игре». Адрес: ${ds.netinv}${pw ? '. Пароль: ' + pw : ''}`
      );
      return toast('Приглашение скопировано — отправь его игрокам');
    }
    if (ds.net === 'host') {
      const campId = val('campId'),
        camp = camps().find(x => x.id === campId);
      remember({ campId, gmName: val('gmName'), gmColor: colVal('gmColor'), pw: val('pw'), port: val('port') || 30777 });
      // без пароля спрашивается один раз на кампанию: ответ «Запустить» запоминается
      const noPw = pref().noPw || {};
      if (!val('pw') && !noPw[campId]) {
        if (
          !(await askOk('Запустить игру без пароля? Подключиться сможет любой, у кого есть ссылка. Для этой кампании я больше не спрошу.'))
        )
          return;
        remember({ noPw: { ...noPw, [campId]: 1 } });
      }
      // незакрытая сессия кампании (ведущий вылетел или закрыл приложение, не закончив игру): продолжить или начать новую
      const run = api.netRunInfo ? await api.netRunInfo(campId) : null;
      const newRun =
        !!run &&
        !(await askOk(
          `Прошлая сессия этой кампании не закончена (игра шла ${new Date(run.seen || run.t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}). Продолжить ее? Тогда у вернувшихся игроков останется твоя версия их персонажей. Иначе начнется новая сессия, и главной будет версия игрока.`,
          'Продолжить'
        ));
      busy = 'Запуск…';
      draw();
      await api.netHostStart({
        port: val('port') || 30777,
        pw: val('pw'),
        name: val('gmName') || 'Ведущий',
        color: colVal('gmColor'),
        campId,
        campName: camp ? camp.name : '',
        newRun,
      });
      busy = '';
      const sn = await startSession(campId);
      toast('Игра запущена. Дай игрокам адрес и пароль.' + (sn ? ` Сессия ${sn} в хронике отмечена как идущая.` : ''));
      await refresh();
      return partyChanged();
    }
    if (ds.nettun) {
      if (ds.nettun === 'cloudflare' && !(await api.netCfHave())) {
        if (
          !(await askOk(
            'Для туннеля Cloudflare нужна их программа cloudflared (около 60 МБ, официальная страница Cloudflare на GitHub). Скачать сейчас? Это делается один раз.'
          ))
        )
          return;
        busy = 'Скачивание cloudflared…';
        draw();
        await api.netCfGet();
      }
      busy = 'Открываю доступ через ' + TUN_NAME[ds.nettun] + '… Обычно это 5–15 секунд.';
      cfPct = 0;
      draw();
      const r = await api.netTunnel(ds.nettun);
      busy = '';
      toast(r.tunFall || 'Ссылка для игроков готова', r.tunFall ? 'bad' : '');
      return refresh();
    }
    if (ds.net === 'tunoff') return (await api.netTunnelStop(), refresh());
    if (ds.netkick) return (await api.netKick(ds.netkick), refresh());
    if (ds.netpreset) return (await api.netPerms(ds.netpreset, null), refresh());
    if (ds.net === 'stop') {
      const camp = st.host.campId || '';
      if (
        !(await askOk(
          'Закончить игру? Игроки отключатся, сессия закроется: при следующем входе главной станет версия игрока.' +
            (camp ? ' Потом откроется черновик итогов сессии: игроки получат итоги при следующем входе в игру.' : '')
        ))
      )
        return;
      await api.netHostStop();
      await refresh();
      if (camp) await endSession(camp);
      return;
    }
    if (ds.net === 'table') return G$.go('table', st.host.campId ? { tableCamp: st.host.campId } : {});
    // «Подготовка» (prep.js): стол кампании из списка выше, сервер не запускается
    if (ds.net === 'prep') {
      const s = document.querySelector('[data-netf="campId"]');
      return G$.Prep && G$.Prep.start(s ? s.value : '');
    }
    if (ds.net === 'join') {
      remember({ url: val('url'), name: val('name'), color: colVal('color') });
      if (!val('name').trim()) return toast('Напиши свое имя — его увидит ведущий', 'bad');
      busy = 'Подключение…';
      draw();
      await api.netConnect({ url: val('url'), pw: val('cpw'), name: val('name').trim(), color: colVal('color') });
      busy = '';
      return refresh();
    }
    if (ds.netpick) return void (await api.netPick(ds.netpick));
    if (ds.net === 'unpick') {
      if (st.client.unsent && !(await askOk('Последние правки листа еще не дошли до ведущего. Все равно сменить персонажа?'))) return;
      giveTo = '';
      return void (await api.netPick(''));
    }
    if (ds.net === 'sheet' && st.client.charId) return G$.go('char', { charId: st.client.charId, tab: 'sheet', char: null });
    if (ds.net === 'tablewin') return api.tableOpenPlayer();
    if (ds.net === 'leave') return (await api.netLeave(), refresh());
    if (ds.net === 'me') {
      const name = val('myname').trim(),
        color = colVal('mycolor');
      if (!name) return toast('Ник не может быть пустым', 'bad');
      remember({ name, color: color || pref().color });
      await api.netMe({ name, color });
      return toast('Ник и цвет отправлены ведущему');
    }
    // журнал партии
    if (ds.netgto !== undefined) {
      giveTo = giveTo === ds.netgto ? '' : ds.netgto;
      return draw();
    }
    if (ds.netgive) {
      const it = pickItem('[data-netgi]');
      if (!it) return;
      await req({ op: 'give', to: ds.netgive, ...it, n: val2('[data-netgn]') }, 'Передано');
      giveTo = '';
      return refresh();
    }
    if (ds.netreq) return (await req({ op: ds.netreq }), refresh());
    if (ds.netput) {
      const it = pickItem('[data-netpi]');
      if (it) await req({ op: 'put', ...it, n: val2('[data-netpn]') }, 'Положено');
      return refresh();
    }
    if (ds.nettake !== undefined) {
      const have = Number(ds.q) || 1;
      let n = 1;
      if (have > 1) {
        const s = await askText(`Сколько взять (из ${have})?`, String(have));
        if (s === null || s === undefined) return;
        n = Number(s) || 1;
      }
      await req({ op: 'take', k: Number(ds.nettake), name: ds.n, n }, 'Взято');
      return refresh();
    }
  } catch (err) {
    busy = '';
    cfPct = 0;
    const msg = String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    toast(msg === 'NO_CLOUDFLARED' ? 'Не найдена программа cloudflared' : msg, 'bad');
    refresh();
  }
}
const TUN_NAME = { cloudflare: 'Cloudflare', localtunnel: 'localtunnel', ngrok: 'ngrok' };
const val2 = sel => Number(($(sel, scope()) || {}).value) || 1;
// галочки разрешений у ведущего
async function onChange(e) {
  const t = e.target;
  if (root && root.contains(t) && t.dataset && t.dataset.netshare) {
    remember({ share: { ...shareOf(), [t.dataset.netshare]: t.checked } });
    return loreTick();
  }
  if (!root || !root.contains(t) || !t.dataset || !t.dataset.netperm) return;
  st.host = await api.netPerms(t.dataset.netpk || '', { [t.dataset.netperm]: t.checked });
  draw();
}
// открытый лист: перечитать персонажа, когда его поменял другой участник (не во время ввода в поле)
async function reloadChar(id) {
  const S = G$.state;
  if (!S || S.view !== 'char' || !S.char || S.char.id !== id) return;
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('#view')) {
    a.addEventListener('blur', () => reloadChar(id), { once: true });
    return;
  }
  if (G$.Sheet && G$.Sheet.editing && G$.Sheet.editing()) {
    // идет правка листа: после «Готово» сохранится версия этого окна (она и уйдет игроку)
    toastUndo(
      'Персонажа поменяли по сети, а здесь идет правка листа',
      async () => {
        G$.Sheet.edit(false);
        S.editSnap = null;
        await reloadChar(id);
      },
      'Перечитать'
    );
    return;
  }
  // недописанная правка листа (пауза 0,4 с) сначала записывается: иначе перечитывание молча выбросило бы ее (и значение
  // поля, которое было в фокусе: его change приходит раньше blur). Встречная правка решается как всегда — ведущий главнее,
  // версия игрока остается в истории версий (аудит сохранения 17.12.2026, п. 3)
  if (G$.flushAll) await G$.flushAll({ final: false }).catch(() => {});
  if (S.view !== 'char' || !S.char || S.char.id !== id) return;
  const fresh = await api.charLoad(id);
  if (!fresh) return;
  Object.keys(S.char).forEach(k => delete S.char[k]);
  Object.assign(S.char, fresh);
  if (typeof G$.render === 'function') G$.render();
}
// стол игрока: правки со стола (свой токен, урон по цели, инициатива) и конец своего хода. Решает ведущий: свое — применяется,
// чужое — урон или лечение по разрешению «Урон по целям» или кнопкой «Применить»
// те же поля, что table.js NET_FIELDS, без места, имени и картинки (сверка — tools/tests/unit.js)
const PATCH_FIELDS = [
  'face',
  'man',
  'reload',
  'aimAt',
  'evalAt',
  'tdef',
  'tloc',
  'tgcov',
  'tgcovdr',
  'tgt',
  'tshots',
  'tflank',
  'tschool',
  'tcov',
  'tfk',
  'tfd',
  'tdec',
  'trapid',
  'elev',
  // полоски 2 и 3 своего токена: { v, max }
  'b2',
  'b3',
];
// значение поля из сети: числа, короткие строки без разметки, да/нет, пусто; объекты — из таких же значений (не глубже 2)
function safeVal(v, depth = 0) {
  if (v === null || v === undefined || typeof v === 'boolean') return { ok: true, v };
  if (typeof v === 'number') return { ok: Number.isFinite(v), v };
  if (typeof v === 'string') return { ok: v.length <= 60 && /^[\p{L}\p{N}\s_.:+-]*$/u.test(v), v };
  if (typeof v === 'object' && depth < 2 && !Array.isArray(v)) {
    const o = {};
    for (const [k, x] of Object.entries(v).slice(0, 12)) {
      const r = safeVal(x, depth + 1);
      if (!r.ok || !/^\w{1,20}$/.test(k)) return { ok: false };
      o[k] = r.v;
    }
    return { ok: true, v: o };
  }
  return { ok: false };
}
// картинка токена от игрока: уменьшенная картинка с диска (data:image, не больше ~60 КБ) или файл из библиотеки приложения
const imgOk = v =>
  (v.length <= 62000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) ||
  (v.length <= 200 && /^[\w\-./]+$/.test(v) && !v.includes('..') && !v.startsWith('/'));
let netQ = Promise.resolve();
const netQueue = fn => (netQ = netQ.then(fn).catch(err => console.error(err)));
async function sceneOf(e) {
  const T = G$.Table,
    S = G$.state,
    open = !!(S && S.view === 'table' && T && T.now && T.now().store),
    st = open ? T.now().store : await Parts.load('table', 'scenes').catch(() => null),
    L = (st && st.scenes) || [],
    sc =
      L.find(s => s.id === e.sid && (s.tokens || []).some(t => t.id === e.tokenId)) ||
      L.find(s => (s.tokens || []).some(t => t.id === e.tokenId)),
    tk = sc && sc.tokens.find(t => t.id === e.tokenId);
  return { T, open, st, sc, tk, onTable: open && T.now().sc === sc };
}
// токен персонажа charId на сцене sc рядом с дверью w: от края токена до отрезка двери — меньше половины клетки
// (стоит в клетке у двери, в том числе по диагонали)
function doorNear(sc, charId, w) {
  const g = (sc && sc.grid && Number(sc.grid.size)) || 70;
  const dSeg = (px, py) => {
    const vx = w.x2 - w.x1,
      vy = w.y2 - w.y1,
      L = vx * vx + vy * vy,
      k = L ? Math.max(0, Math.min(1, ((px - w.x1) * vx + (py - w.y1) * vy) / L)) : 0;
    return Math.hypot(px - (w.x1 + k * vx), py - (w.y1 + k * vy));
  };
  return (sc.tokens || []).some(t => {
    if (!charId || t.charId !== charId || t.hidden) return false;
    const s = (Number(t.size) || 1) * g,
      x0 = Number(t.x) || 0,
      y0 = Number(t.y) || 0;
    // ближайшая к двери точка токена: проверка по краю квадрата токена с шагом в четверть клетки
    for (let i = 0; i <= 4 * (Number(t.size) || 1); i++)
      for (const [px, py] of [
        [x0 + (i * g) / 4, y0],
        [x0 + (i * g) / 4, y0 + s],
        [x0, y0 + (i * g) / 4],
        [x0 + s, y0 + (i * g) / 4],
      ])
        if (dSeg(px, py) < g / 2) return true;
    return false;
  });
}
// свой токен игрока: его персонаж или спутник его персонажа (pets.js: у листа спутника pet.owner — id хозяина)
const myTok = (e, tk) => !!e.charId && !!tk.charId && (tk.charId === e.charId || (!!G$.Pets && G$.Pets.ownerOf(tk.charId) === e.charId));
async function applyPatch(e) {
  const { T, open, st, sc, tk, onTable } = await sceneOf(e);
  if (!tk) return;
  // лист спутника — чтобы узнать хозяина (стол может быть закрыт)
  if (tk.charId && tk.charId !== e.charId && G$.Pets) await G$.Pets.charOf(tk.charId);
  const P = e.perms || {},
    own = (myTok(e, tk) && P.move !== false) || (tk.party && P.party);
  let changed = false;
  const doneOf = async X => {
    if (X.open) {
      if (X.T.now().ts) X.T.now().ts.dirtyVis = true;
      if (X.T.kit && X.T.kit.save) X.T.kit.save();
      if (X.T.kit && X.T.kit.panel) X.T.kit.panel();
      if (X.T.kit && X.T.kit.draw) X.T.kit.draw();
    } else if (X.st) await Parts.save('table', 'scenes', X.st);
  };
  const done = () => doneOf({ T, open, st });
  // решение ведущего позже (кнопка): сцена перечитывается, иначе сохранился бы старый снимок поверх новых правок
  const later = fn => async () => {
    const X = await sceneOf(e);
    if (!X.tk) return;
    await fn(X);
    await doneOf(X);
  };
  if (e.f && own) {
    const f = e.f;
    // прислано только то, что поменялось: недостающая координата — прежняя
    const nx = 'x' in f ? +f.x : tk.x,
      ny = 'y' in f ? +f.y : tk.y;
    // правило движения сцены (стоп или только в свой ход): ход игрока — запросом, ведущий решает «Разрешить»
    const C = sc.combat || {},
      stop = sc.moveRule === 'none' || (sc.moveRule === 'turn' && C.on && C.active && C.active !== tk.id);
    // пауза ведущего: ход игрока не принимается (токен вернется со следующим столом)
    if (sc.paused && ('x' in f || 'y' in f)) return;
    if (('x' in f || 'y' in f) && Number.isFinite(nx) && Number.isFinite(ny) && stop) {
      const go = later(X => {
        if (X.onTable && X.T.kit && X.T.kit.stepTo) X.T.kit.stepTo(X.tk, nx, ny);
        else if (X.T.stepOff) X.T.stepOff(X.sc, X.tk, nx, ny);
      });
      toastUndo(
        `${e.name || 'Игрок'} просит сдвинуть «${tk.name || 'токен'}» (${sc.moveRule === 'none' ? 'движение остановлено' : 'сейчас не его ход'})`,
        go,
        'Разрешить'
      );
      // без разрешения у игрока токен вернется на место со следующим столом
      changed = true;
    } else if (('x' in f || 'y' in f) && Number.isFinite(nx) && Number.isFinite(ny)) {
      const ok = onTable && T.kit && T.kit.stepTo ? T.kit.stepTo(tk, nx, ny) : T.stepOff ? T.stepOff(sc, tk, nx, ny) : false;
      if (!ok) toast(`${e.name || 'Игрок'}: стена мешает пройти`, 'bad');
      changed = true;
    }
    for (const k of PATCH_FIELDS)
      if (k in f) {
        const r = safeVal(f[k]);
        if (!r.ok) continue;
        if (r.v === null || r.v === undefined) delete tk[k];
        else tk[k] = r.v;
        changed = true;
      }
  }
  // имя и картинка своего токена — с разрешением «Имя и картинка» (двигать токен для этого не нужно)
  const mine = myTok(e, tk) || (tk.party && P.party);
  if (e.f && mine && P.look) {
    if (typeof e.f.name === 'string') {
      const n = e.f.name.replace(/[<>]/g, '').trim().slice(0, 60);
      if (n && n !== tk.name) {
        tk.name = n;
        changed = true;
      }
    }
    if (typeof e.f.img === 'string' && e.f.img !== tk.img && imgOk(e.f.img)) {
      tk.img = e.f.img;
      changed = true;
    }
  }
  if (e.init != null && own && sc.combat) {
    const r = (sc.combat.list || []).find(x => x.tid === tk.id);
    if (r) {
      r.init = e.init;
      changed = true;
    }
  }

  if (e.hp != null && e.hp !== 0 && !own) {
    const what = `${e.hp < 0 ? 'урон ' + -e.hp : 'лечение ' + e.hp} по «${tk.name || 'токену'}»`,
      apply = later(X => {
        if (X.onTable && X.T.kit && X.T.kit.hpTok) X.T.kit.hpTok(X.tk, e.hp);
        else if (X.tk.hp) X.tk.hp.v = Math.max(0, Math.min(Number(X.tk.hp.max) || Infinity, (Number(X.tk.hp.v) || 0) + e.hp));
        if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Стол', text: `${e.name || 'Игрок'}: ${what} — применено` });
      });
    // est — игрок считал без СП, защит и хитов цели (их он не получает, аудит 5, п. 2): только просьба, даже с «Урон по целям»
    const est = !!(e.f && e.f.est);
    if (P.dmg && !est) await apply();
    else toastUndo(`${e.name || 'Игрок'}: ${what}${est ? ' (посчитано без СП и защит цели)' : ''}`, apply, 'Применить');
  }
  if (changed) await done();
}
// игрок закончил свой ход: ход дальше, если сейчас ходит его токен
async function applyTurn(e) {
  const { T, open, sc, tk, onTable } = await sceneOf(e);
  if (!tk || !sc || !sc.combat || sc.combat.active !== tk.id) return;
  const P = e.perms || {};
  if (tk.charId && tk.charId !== e.charId && G$.Pets) await G$.Pets.charOf(tk.charId);
  if (!(myTok(e, tk) || (tk.party && P.party))) return;
  if (!open || !onTable)
    return toast(`${e.name || 'Игрок'} закончил ход — открой сцену «${sc.name || 'Сцена'}», чтобы передать ход дальше`);
  if (T.kit && T.kit.side && T.kit.side.show) T.kit.side.show('combat', { keepFold: true });
  setTimeout(() => {
    // двойное «Закончить ход»: к этому моменту ход мог уже уйти дальше
    if (sc.combat.active !== tk.id) return;
    const b = document.querySelector('[data-tcnext], [data-tcnext2]');
    if (!b) return toast(`${e.name || 'Игрок'} закончил ход — передай ход кнопкой «Следующий»`);
    b.click();
    toast(`${e.name || 'Игрок'} закончил ход`);
  }, 60);
}
// ход игрока токеном: свой токен (если не запрещено) или токен партии (если разрешено); на любой сцене стола
function moveToken(e) {
  const T = G$.Table,
    P = e.perms || {};
  if (!T || !T.now || !isFinite(e.x) || !isFinite(e.y)) return;
  const ok = tk => (myTok(e, tk) && P.move !== false) || (tk.party && P.party);
  // стол закрыт: сцены в памяти могли устареть — ход пишется прямо в сохраненные сцены
  const S = G$.state;
  const wall = () => toast(`${e.name || 'Игрок'}: стена мешает пройти`, 'bad');
  if (!S || S.view !== 'table')
    return (
      T.moveExternal &&
      T.moveExternal(e.tokenId, e.x, e.y, ok, e.face).then(r => {
        if (r === 'wall') wall();
      })
    );
  const dbg = T.now(),
    scenes = (dbg.store && dbg.store.scenes) || (dbg.sc ? [dbg.sc] : []),
    tk = scenes.flatMap(s => s.tokens || []).find(t => t.id === e.tokenId);
  if (!tk || !ok(tk)) return;
  // правило движения сцены (остановлено или только в свой ход) — как у просьбы через patch; поворот на месте разрешен
  {
    const sc0 = scenes.find(s => (s.tokens || []).includes(tk)) || {},
      C = sc0.combat || {},
      moved = Math.abs(e.x - tk.x) > 0.5 || Math.abs(e.y - tk.y) > 0.5;
    if (moved && (sc0.moveRule === 'none' || (sc0.moveRule === 'turn' && C.on && C.active && C.active !== tk.id))) {
      if (T.kit && T.kit.push) T.kit.push();
      return toast(`${e.name || 'Игрок'}: ${sc0.moveRule === 'none' ? 'движение остановлено' : 'сейчас не его ход'}`, 'bad');
    }
  }
  // на открытой сцене — как ход ведущего: к сетке, сквозь стену нельзя, зоны срабатывают
  if (dbg.sc && (dbg.sc.tokens || []).includes(tk) && T.kit && T.kit.stepTo) {
    if (!T.kit.stepTo(tk, e.x, e.y)) wall();
  } else {
    // сцена не открыта у ведущего: стены проверяются по ее данным
    const sc = scenes.find(s => (s.tokens || []).includes(tk));
    if (T.stepOff && !T.stepOff(sc, tk, e.x, e.y)) wall();
  }
  // направление взгляда своего токена
  if (Number.isFinite(e.face)) {
    tk.face = e.face;
    if (dbg.ts) dbg.ts.dirtyVis = true;
  }
  if (T.kit && T.kit.save) T.kit.save();
  if (T.kit && T.kit.draw) T.kit.draw();
}
// служебные сообщения синхронизации (затертая правка, забранный персонаж): не всплывают, а отмечаются значком
// синхронизации в левом верхнем углу (util-base.js syncMark); текст — в его подсказке
function netNote(text, kind = 'ok') {
  syncMark(kind, text);
}
// ведущий закрыл правку листа: поля своего листа не принимают ввод (правку все равно отклонил бы ведущий)
document.addEventListener(
  'focusin',
  e => {
    const C = st.client || {},
      S = G$.state;
    if (!C.on || !C.perms || C.perms.sheet !== false || !S || S.view !== 'char' || S.charId !== C.charId) return;
    const t = e.target;
    if (!t.matches || !t.matches('#view input, #view select, #view textarea, #view [contenteditable="true"]')) return;
    if (t.closest('[data-gq], .gq, [data-roll], .search')) return;
    t.blur();
    toast('Ведущий закрыл правку листа: смотреть можно, менять — нет', 'bad');
  },
  true
);
// игрок: связь с ведущим пропала (идет переподключение) — плашка на экране, ходы и правки до ведущего пока не доходят
if (has())
  api.onNet(e => {
    if (e.type === 'client' && e.status) {
      const off = !!(e.status.on && e.status.state === 'нет связи');
      if (off !== document.body.classList.contains('net-off'))
        syncMark(off ? 'bad' : 'ok', off ? 'Нет связи с ведущим' : 'Связь с ведущим есть');
      document.body.classList.toggle('net-off', off);
    }
  });
if (has())
  api.onNet(e => {
    if (e.type === 'chat' && e.m && G$.Chat) return G$.Chat.add(e.m, !st.host.on);
    if (e.type === 'toast' && e.text) return netNote(String(e.text).slice(0, 300));
    // оболочка: файл данных поврежден (main.js readJSON) — сообщением, а не только значком
    if (e.type === 'datawarn' && e.text) return toast(String(e.text).slice(0, 400), 'err');
    // модификатор от ведущего — в корзину к следующему броску
    if (e.type === 'mod' && G$.Basket) {
      G$.Basket.add('Ведущий: ' + e.name, e.v);
      return toast(`Ведущий: ${e.name} ${e.v > 0 ? '+' : ''}${e.v} к следующему броску`);
    }
    // пропущенный чат после (пере)подключения: записи с теми же id не дублируются
    if (e.type === 'chatlog' && G$.Chat) {
      for (const m of e.list || []) G$.Chat.add({ ...m, net: m.net || 'ведущий' }, true);
      return;
    }
    if (e.type === 'req') return onReq(e);
    // у игрока: записки партии, видимые ему
    if (e.type === 'notes') return PNotes.netSet(e.list, e.gm);
    // игрок: ведущий открыл стол — главное окно переходит на «Стол» (полный интерфейс с правами игрока)
    if (e.type === 'tableopen') return !/[?&]player=/.test(location.search) && G$.state && G$.state.view !== 'table' && G$.go('table');
    if (e.type === 'mark' && e.m) return G$.Table && G$.Table.mark && G$.Table.mark(e.m);
    // у игрока: лор и хроника кампании от ведущего
    if (e.type === 'lore' && e.book && G$.Lore && G$.Lore.putNet) {
      let news = [];
      G$.Lore.ensure()
        .then(() => ((news = sessNews(e.book)), G$.Lore.putNet(e.book, { gm: e.gm || '', host: e.host || '', t: Date.now() })))
        .then(ok => {
          if (!ok) toast(`У тебя есть своя книга с тем же номером, что кампания ведущего «${e.book.name}»: копию лора не сохраняю`, 'bad');
          else if (news.length) {
            loreSeen.add(e.book.id);
            toast(
              `«${e.book.name}»: ${news.length > 1 ? 'добавлены итоги сессий ' : 'добавлены итоги сессии '}${news.join(', ')}. Смотри в разделе «Хроника»`
            );
          } else if (!loreSeen.has(e.book.id)) {
            loreSeen.add(e.book.id);
            toast(`Лор и хроника кампании «${e.book.name}» получены — смотри в разделе «Лор»`);
          }
        });
      return;
    }
    if (e.type === 'char') {
      // у ведущего: правки игрока вне игры не приняты (он тоже менял персонажа) — версия игрока в истории
      if (e.offline === true) {
        toast(`${e.from}: правки персонажа вне игры не приняты, раз ты тоже его менял. Версия игрока — в истории версий персонажа`);
        return refresh();
      }
      if (e.offline === 'game') {
        toast(`${e.from}: правка персонажа не принята — ты менял его одновременно. Версия игрока — в истории версий персонажа`);
        return refresh();
      }
      if (e.mine) {
        if (e.offline === 'sent') toast('Твои правки, сделанные вне игры, отправлены ведущему');
        else if (e.offline === 'kept')
          toast('Лист обновлен по игре: пока тебя не было, ведущий менял персонажа. Твоя версия сохранена в истории версий', 'bad');
        // игрок уже на столе ведущего: стол остается, лист открывается его действием (двойной щелчок по своему токену или «Персонажи»)
        else if (G$.state && G$.state.view === 'table')
          toast('Персонаж получен — лист открывается двойным щелчком по твоему токену или в «Персонажах»');
        else toast('Персонаж получен — открываю лист');
        refresh();
        if (G$.state && G$.state.view === 'table') return;
        return G$.go('char', { charId: e.id, tab: 'sheet', char: null });
      }
      if (e.denied) toast('Ведущий закрыл правку листа: остается его версия', 'bad');
      else if (e.conflict) toast('Ведущий поменял персонажа одновременно с тобой: остается его версия. Твоя — в истории версий', 'bad');
      else if (e.lost) toast('Пока не было связи, ведущий поменял персонажа: остается его версия. Твоя — в истории версий', 'bad');
      else if (e.from && Date.now() - (fromSeen[e.from] || 0) > 60000) {
        // не чаще раза в минуту на игрока: лист сохраняется сам после каждой правки
        fromSeen[e.from] = Date.now();
        toast(`${e.from} меняет своего персонажа`);
      }
      freshChar(e.id);
      return refresh();
    }
    // ходы и правки игроков — по очереди: при закрытом столе каждая читает сцены с диска и записывает обратно,
    // одновременные записи затирали бы друг друга
    if (e.type === 'move') return netQueue(() => moveToken(e));
    if (e.type === 'patch') return netQueue(() => applyPatch(e));
    // звук саундпада ведущего
    if (e.type === 'sfx') return G$.Sound && G$.Sound.netFx(e);
    // игрок щелкнул по зоне-триггеру — срабатывает на открытом столе ведущего (та же сцена)
    if (e.type === 'zone') {
      if (/[?&]player=/.test(location.search)) return;
      const K = G$.Table && G$.Table.kit,
        sc = G$.Table && G$.Table.now && G$.Table.now().sc;
      // двери, вещи и зоны меняет только открытый стол ведущего с той же сценой: иначе запись устаревшего стола
      // затерла бы ходы, записанные мимо стола. Ведущему — подсказка, что игрок просит
      if (!G$.state || G$.state.view !== 'table' || !sc || (e.sid && e.sid !== sc.id))
        return toast(`${e.name || 'Игрок'} просит действие на сцене, которая у тебя не открыта`);
      // игрок просит поставить токен своего персонажа (вкладка «Персонаж»): один токен на сцену, в точку его взгляда
      const pm = String(e.id || '').match(/^place:(-?\d+),(-?\d+)$/);
      if (pm) {
        if (!e.charId || !K) return;
        if (sc.tokens.some(t => t.charId === e.charId)) return toast(`${e.name || 'Игрок'}: токен уже на сцене`);
        (async () => {
          await K.need([e.charId]);
          K.multi.dropAdd(e.charId, '', Number(pm[1]), Number(pm[2]));
          toast(`${e.name || 'Игрок'} поставил токен своего персонажа`);
        })().catch(err => console.error(err));
        return;
      }
      // игрок просит поставить токен своего спутника (pets.js): рядом с токеном хозяина, иначе в середину видимой ведущему сцены
      const pp = String(e.id || '').match(/^pplace:([A-Za-z0-9_-]+)$/);
      if (pp) {
        if (!e.charId || !K) return;
        (async () => {
          const pc = G$.Pets ? await G$.Pets.charOf(pp[1]) : null;
          if (!pc || !pc.pet || pc.pet.owner !== e.charId) return toast(`${e.name || 'Игрок'}: это не его спутник`, 'bad');
          if (sc.tokens.some(t => t.charId === pc.id)) return toast(`${e.name || 'Игрок'}: «${pc.name}» уже на сцене`);
          const g = (sc.grid && sc.grid.size) || 70,
            o = sc.tokens.find(t => t.charId === e.charId);
          await K.need([pc.id]);
          K.multi.dropAdd(pc.id, '', o ? o.x + (o.size || 1) * g + g / 2 : g * 3, o ? o.y + g / 2 : g * 3);
          toast(`${e.name || 'Игрок'} поставил токен спутника «${pc.name}»`);
        })().catch(err => console.error(err));
        return;
      }
      // вещи на карте: взять из контейнера или с пола своему персонажу, убрать вещь с пола в контейнер
      const tm = String(e.id || '').match(/^(take|stash):([^:]+):([^:]+)(?::(.*))?$/);
      if (tm) {
        if (!G$.TableItems) return;
        if (tm[1] === 'take') return G$.TableItems.netTake(tm[2], Number(tm[3]), e.charId, e.name, tm[4]);
        // контейнер — тоже не скрытый и не на слое ведущего (аудит 5, п. 10)
        const box = sc.tokens.find(q => q.id === tm[3]);
        if (!e.charId || !box || box.hidden || box.layer === 'gm' || box.gm) return;
        return G$.TableItems.stash((t => (t && !t.hidden && t.layer !== 'gm' ? t : null))(sc.tokens.find(q => q.id === tm[2])), tm[3]);
      }
      // щелчок игрока по значку двери: незапертая и не тайная дверь открывается или закрывается (не во время паузы)
      if (/^door:/.test(String(e.id || '')) && sc.paused) return;
      if (/^door:/.test(String(e.id || ''))) {
        const key = String(e.id).slice(5),
          at = key.match(/^@(-?\d+),(-?\d+)$/),
          w =
            sc &&
            (!e.sid || e.sid === sc.id) &&
            (sc.walls || []).find(
              q => q.door && (at ? Math.abs((q.x1 + q.x2) / 2 - at[1]) <= 1 && Math.abs((q.y1 + q.y2) / 2 - at[2]) <= 1 : q.id === key)
            );
        if (!w || w.secret) return;
        // дверь — только рядом: токен персонажа игрока касается двери или стоит в соседней клетке (решение автора
        // 14.12.2026, аудит 5, п. 10: «только в 1 клетке»)
        if (!doorNear(sc, e.charId, w)) return toast(`${e.name || 'Игрок'} тянется к двери издалека: нужно подойти к ней вплотную`);
        if (w.locked) return toast(`${e.name || 'Игрок'} дергает запертую дверь`);
        w.open = !w.open;
        if (K && K.save) {
          const D = G$.Table.now();
          if (D.ts) D.ts.dirtyVis = true;
          K.save();
          K.push();
          K.draw();
        }
        return;
      }
      if (K && K.zoneClick && sc && (!e.sid || e.sid === sc.id)) K.zoneClick(e.id, e.charId, true);
      return;
    }
    // цели другого участника — уголки его цветом
    if (e.type === 'tgts' && e.m) return G$.Table && G$.Table.netTgts && G$.Table.netTgts(e.m);
    // музыка и обстановка ведущего
    if (e.type === 'music') return G$.Sound && G$.Sound.netApply(e);
    if (e.type === 'turn') return applyTurn(e);
    if (e.type === 'join') toast(`${e.name} подключается к игре`);
    if (e.type === 'pick') toast(`${e.name} играет за: ${e.charName}`);
    // игрок принес персонажа: у ведущего список персонажей стола и главной перечитывается
    if (e.type === 'roster') {
      const T = G$.Table;
      if (T && T.now && T.now().ts) {
        api.charList().then(L => {
          T.now().ts.roster = L;
          if (T.kit && T.kit.side) T.kit.side.render('actors');
        });
      }
      if (G$.state && G$.state.view === 'home' && G$.go) G$.go('home');
      return;
    }
    if (e.type === 'leave')
      toast(
        e.bye ? `${e.name} вышел из игры` : `${e.name}: связь потеряна. Вернется в эту игру — главной останется твоя версия его персонажа`
      );
    if (e.type === 'err') toast(e.text, 'bad');
    if (e.type === 'bye') toast(e.text, 'bad');
    if (e.type === 'tunlost')
      toast('Доступ через интернет закрылся: ссылка больше не работает. Открой его заново и дай игрокам новую ссылку.', 'bad');
    if (e.type === 'tunretry') toast('Доступ через интернет оборвался. Поднимаю заново с той же ссылкой, игроки переподключатся сами');
    if (e.type === 'tunback' && e.changed)
      toast('Доступ через интернет снова открыт, но ссылка поменялась: прежняя занята. Дай игрокам новое приглашение', 'bad');
    else if (e.type === 'tunback') toast('Доступ через интернет снова открыт, ссылка прежняя');
    if (e.type === 'perms' && st.client.on && st.client.perms) toast('Ведущий поменял твои разрешения');
    // выбранный способ туннеля не сработал: net-tunnel.js пробует запасной
    if (e.type === 'tuntry' && busy) return ((busy = e.why + ' Пробую ' + TUN_NAME[e.kind] + '…'), draw());
    if (e.type === 'cfdl') {
      cfPct = e.pct;
      const p = root && $('.net-busy', root);
      if (p && busy) p.textContent = busy + ' ' + cfPct + '%';
      return;
    }
    refresh();
  });
document.addEventListener('click', onClick);
document.addEventListener('change', onChange);

const Net = {
  partyPop,
  // ведущий сейчас ведет сетевую игру
  isHost: () => !!(st && st.host && st.host.on),
  open(el) {
    root = el;
    draw();
    refresh();
  },
  status: () => st,
  // кампания для запуска игры (кнопка «По сети» у кампании на главной)
  prefer: campId => remember({ campId }),
  partyChanged,
  PERMS,
  COLORS,
};
export { Net };
// вкладки частей экрана (Все, Провести игру, Подключиться, Игроки): щелчок и стрелки
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('.net-parts [data-netgo]');
  if (!t) return;
  void G$.go('net', { netPart: t.dataset.netgo }).then(() => {
    const b = document.querySelector(`.net-parts [data-netgo="${t.dataset.netgo}"]`);
    if (b) b.focus();
  });
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (!t || !t.closest || !t.closest('.net-parts') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault();
  const L = [...t.closest('.net-parts').querySelectorAll('[data-netgo]')],
    i = L.indexOf(t),
    n = L[(i + (e.key === 'ArrowRight' ? 1 : L.length - 1)) % L.length];
  if (n) n.click();
});
