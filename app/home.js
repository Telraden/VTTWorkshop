import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { $, $$, HTM, askOk, askText, cleanChar, clone, esc, icon, setTheme, smartHit, toast, toastUndo, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Campaign } from './campaign.js';
import { Lore } from './lore.js';
import { Rules } from './rules.js';
import { Fresh, normQ } from './util-base.js';
import { lazyMake } from './lazy.js';
import { Chars, Trash, Kind } from './data-io.js';
import { Sel } from './ui-select.js';
// Главная: список персонажей, кампании, импорт и резервные копии, плитки инструментов
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
// что поддерживает импорт — одной строкой для подсказок и ошибок
const FORMATS = 'Поддерживаются .json VTT Workshop и Pathbuilder 2e, .gcs (GCS 5) и .xml GMentor';
// окно «Новый персонаж: система»: импорт сразу при создании — кнопки главной «Импорт» и «Загрузить несколько»
const SYS_IMP = () =>
  HTM`<div class="row gap sys-imp"><span class="muted">Персонаж уже есть в файле (GCS, GMentor, Pathbuilder, VTT Workshop)?</span>                <button type="button" class="btn ghost sm" data-sysimp="imp">${icon('import')}Импорт из файла</button>                <button type="button" class="btn ghost sm" data-sysimp="impMany">${icon('import')}Загрузить несколько</button></div>`;
// пакетный импорт: не больше стольких файлов за раз
const BATCH_MAX = 200;
// Пустой черновик «Создания»: отпечаток нового персонажа хранится вне его данных (Fresh в util-base.js, localStorage по id),
// в файл, экспорт, копии и сеть не попадает. Если из «Создания» ушли без единой правки, на главной черновик удаляется
// без вопроса (а не остается «Без имени»). Не трогается, пока открыт в другой вкладке.
const markFresh = c => Fresh.mark(c);
async function dropFresh(list) {
  Fresh.keep(list.map(x => x.id));
  const cand = list.filter(x => x.wiz && !String(x.name || '').trim());
  if (!cand.length) return list;
  const open = new Set(
    ((G$.Tabs && G$.Tabs.list && G$.Tabs.list()) || [])
      .filter(t => t.snap && t.snap.view === 'char' && !(G$.Tabs.active && G$.Tabs.active() === t.id))
      .map(t => t.snap.charId)
  );
  const gone = new Set();
  for (const x of cand) {
    if (open.has(x.id)) continue;
    const mark = Fresh.get(x.id);
    const c = await api.charLoad(x.id).catch(() => null);
    if (!c) continue;
    // без отметки в localStorage — отметка прежних версий (поле freshSig в файле)
    const same = mark ? Fresh.hash(c) === mark : c.freshSig && Fresh.sigOf(c) === c.freshSig;
    if (same) {
      await api.charDelete(x.id);
      Fresh.drop(x.id);
      gone.add(x.id);
    } else {
      if (mark) Fresh.drop(x.id);
      // персонаж изменен: старая отметка из файла убирается
      if (c.freshSig) {
        delete c.freshSig;
        await Chars.save(c);
      }
    }
  }
  return gone.size ? list.filter(x => !gone.has(x.id)) : list;
}
// короткое описание системы в окне выбора (что за система и что в ней создается)
const SYS_ABOUT = {
  fom2: 'Fate в мире Морровинда: аспекты, знак рождения, народ, навыки, трюки',
  gurps4: 'Универсальная система на очках: атрибуты, черты, навыки, заклинания',
  avpp: 'Warcraft на правилах GURPS 4e: расы и классы Азерота, школы магии, ремесло',
  dnd2024: 'Открытый контент SRD 5.2: класс, вид, предыстория, характеристики, заклинания',
  pf2e: 'Открытый контент ORC: класс, народ, наследие, предыстория, черты',
};
// корзина удаленных персонажей — data-io.js Trash
const { MAX: TRASH_MAX, DAYS: TRASH_DAYS, get: trashGet, put: trashPut } = Trash;
// поиск, порядок и вкладка кампании помнятся между запусками (kv home:ui)
let uiLoaded = false,
  hMenuBound = false,
  // снятие выбора карточек (ui-select.js) — одно подключение на открытую главную
  homeSelOff = null;
const saveHomeUi = hs => api.kvSet('home:ui', { q: hs.q || '', sort: hs.sort || 'date', camp: hs.camp || '' });
// имя копии: «Имя (копия)», дальше «Имя (копия 2)», «Имя (копия 3)»; хвосты «(копия) (копия)» снимаются
function copyName(name, names) {
  const base = String(name || '')
    .replace(/(\s*\(копия(?: \d+)?\))+\s*$/, '')
    .trim();
  const have = new Set(names.map(n => String(n || '').trim()));
  if (!have.has(base + ' (копия)')) return base + ' (копия)';
  let k = 2;
  while (have.has(`${base} (копия ${k})`)) k++;
  return `${base} (копия ${k})`;
}
// импорт персонажей из файлов — ленивый модуль charImport (char-import.js): собирается при первом импорте
const IM = lazyMake('charImport', m => m.makeImport({ copyName, FORMATS, BATCH_MAX }));
const [importChar, importFile, choose, importBatch0] = ['importChar', 'importFile', 'choose', 'importBatch'].map(IM);
// выбор файла и импорт поверх персонажа: кнопки «Импорт» в мини-листе и в шапке листа
async function importOver(charId, after) {
  const f = await api.openText(['json', 'gcs', 'xml']);
  if (!f) return false;
  return importChar(f, { into: charId, after });
}
reg({ importChar: () => importChar, importOver: () => importOver });
async function home(v) {
  // имена приложения приходят через реестр: модуль подключен раньше app.js
  const { ENGINES, crumbs, ensureTpl, go, homeState, newChar, openBuilder, render, state, topAct } = G$;
  if (!uiLoaded) {
    uiLoaded = true;
    const u = await api.kvGet('home:ui', null);
    if (u && typeof u === 'object') {
      if (typeof u.q === 'string') homeState.q = u.q;
      if (['date', 'name', 'sys'].includes(u.sort)) homeState.sort = u.sort;
      if (typeof u.camp === 'string') homeState.camp = u.camp;
    }
  }
  setTheme(null);
  crumbs(['Home']);
  // сообщение, отложенное до перезагрузки (восстановление из копии)
  try {
    const m = sessionStorage.getItem('vtt:afterReload');
    if (m) {
      sessionStorage.removeItem('vtt:afterReload');
      setTimeout(() => toast(m), 300);
    }
  } catch (e) {
    /* хранилище сессии недоступно: сообщение не покажется, данные уже восстановлены */
  }
  // «Системы и пакеты» — в настройках, «Настройки» — шестерня в шапке (решения автора 14.12.2026): в старом интерфейсе кнопки прежние
  topAct(
    G$.Qol && G$.Qol.get('oldUi')
      ? HTM`<button type="button" class="btn ghost" data-go="systems">${icon('package')}Системы и пакеты</button><button type="button" class="btn ghost" data-go="about">${icon('settings')}\
        Настройки</button>`
      : ''
  );
  if (G$.Qol && G$.Qol.ready) await G$.Qol.ready;
  const oldUi = !!(G$.Qol && G$.Qol.get('oldUi'));
  const [list0, sys, trash] = await Promise.all([api.charList(), api.sysList(), trashGet()]);
  const listAll = await dropFresh(list0);
  // спутники (pets.js) — не отдельной строкой, а под хозяином; спутник без хозяина в списке — обычной строкой
  const petsBy = new Map();
  for (const c of listAll) if (c.petOf && listAll.some(o => o.id === c.petOf)) petsBy.set(c.petOf, [...(petsBy.get(c.petOf) || []), c]);
  const list = listAll.filter(c => !(c.petOf && petsBy.has(c.petOf)));
  // выбранные карточки для действий сразу над несколькими персонажами; щелчок по пустому месту списка и Esc снимают выбор
  // (ui-select.js, решение автора 15.12.2026; повторное нажатие — тот же флажок)
  const sel = new Set();
  if (homeSelOff) homeSelOff();
  homeSelOff = Sel.on({
    root: () => document.getElementById('clist'),
    item: '.citem',
    has: () => sel.size > 0,
    clear: () => {
      sel.clear();
      draw();
    },
  });
  G$.SYSLIST = sys;
  await Lore.ensure();
  const cbooks = Lore.books().filter(b => b.kind === 'campaign'),
    camps = [...new Set([...cbooks.map(b => b.name), ...list.map(c => c.campaign)].filter(Boolean))].sort();
  // дата в игре у кампаний: общий календарь (kv cal:<id кампании>) и календарь системы кампании
  const CAMP_CAL = {},
    SYS_CAL = {};
  await Promise.all(
    cbooks.map(async b => {
      CAMP_CAL[b.id] = await api.kvGet('cal:' + b.id, null);
      if (b.sys && !SYS_CAL[b.sys]) SYS_CAL[b.sys] = Campaign.calendarOf(await api.sysGet(b.sys));
    })
  );
  // свой календарь кампании главнее календаря системы
  const calK = B =>
    Campaign.calendarOf(null, B.id) !== Campaign.GREG
      ? Campaign.calendarOf(null, B.id)
      : (B.sys && SYS_CAL[B.sys]) || Campaign.calendarOf(null);
  // задать дату кампании: она ложится в общий календарь и в календарь каждого персонажа кампании
  const setCampDate = async (B, t) => {
    for (const key of new Set(['cal:' + B.id, 'cal:' + B.name])) await api.kvSet(key, t);
    CAMP_CAL[B.id] = t;
    for (const x of list.filter(c => c.campId === B.id || c.campaign === B.name)) {
      const c = await api.charLoad(x.id);
      if (!c) continue;
      const old = c.calendar || {};
      c.calShared = true;
      c.calendar = { ...old, y: t.y, m: t.m, d: t.d, h: t.h, stamp: t.stamp, log: old.log || [] };
      if (t.min) c.calendar.min = t.min;
      else delete c.calendar.min;
      delete c.calendar.wshift;
      await Chars.save(c);
    }
  };
  const dateDlg = async B => {
    const S = B.sys ? await api.sysGet(B.sys) : null,
      K = Campaign.calendarOf(S, B.id),
      t0 = CAMP_CAL[B.id] || { ...K.start, h: K.start.h ?? 8 };
    const box = Rules.modal(
      HTM`<h2>Дата в игре</h2><p><b>${esc(B.name)}</b></p><p class="muted">Общая дата для всех персонажей кампании. Время, прошедшее у одного, идет у всех.</p>
        <div class="row gap"><label class="f">День<input type="number" min="1" data-cd="d" value="${t0.d}" style="width:5rem"></label>\
        <label class="f">Месяц<select data-cd="m" style="min-width:9rem">${K.months
          .map((m, i) => `<option value="${i}"${i === t0.m ? ' selected' : ''}>${esc(m[0])}</option>`)
          .join('')}</select></label>\
        <label class="f">Год${K.era ? ' (' + esc(K.era) + ')' : ''}<input type="number" data-cd="y" value="${t0.y}" style="width:7rem"></label>\
        <label class="f">Час<input type="number" min="0" max="23" data-cd="h" value="${t0.h}" style="width:5rem"></label></div>
        ${B.sys ? '' : '<p class="muted small">У кампании не задана система, поэтому календарь обычный.</p>'}
        <div class="row gap"><button type="button" class="btn" data-cdok="1">Сохранить дату</button></div>`
    );
    box.onclick = async ev => {
      if (!ev.target.closest('[data-cdok]')) return;
      const g = k => Number($(`[data-cd="${k}"]`, box).value),
        m = Math.max(0, Math.min(K.months.length - 1, g('m') || 0)),
        t = {
          y: g('y') || 1,
          m,
          d: Math.max(1, Math.min(K.months[m][1], g('d') || 1)),
          h: Math.max(0, Math.min(23, g('h') || 0)),
          log: (CAMP_CAL[B.id] || {}).log || [],
          stamp: Date.now(),
        };
      await setCampDate(B, t);
      $('#mdl').remove();
      toast(`Дата кампании «${B.name}»: ${Campaign.dateText(K, t)}`);
      render();
    };
  };
  // сетевая игра по этой кампании идет: сколько игроков подключено
  const netLine = B => {
    const N = B && G$.Net && G$.Net.status(),
      H = N && N.host;
    if (!H || !H.on || (H.campId || '') !== B.id) return '';
    const n = (H.players || []).length;
    return HTM`<p class="small net-live">Сетевая игра идет · игроков: ${n}${n ? ' (' + esc(H.players.map(p => p.name).join(', ')) + ')' : ''}</p>`;
  };
  // вкладка кампании: свой стол, сеть, хроника и лор; система и дата; редкое (переименовать, удалить) — в «⋯».
  // Имя кампании и число персонажей — на вкладке над блоком, «Новый персонаж» — в строке «Персонажи» (берет кампанию вкладки):
  // здесь не повторяются (замечание автора 20.12.2026 «эта менюшка вся ну очень перегружена»)
  const hub = () => {
    const k = homeState.camp;
    if (!k || k === '-') return '';
    const b = Lore.byName(k),
      B = b && Lore.book(b.id);
    if (!B)
      return HTM`<div class="camp-hub"><div class="row gap"><button type="button" class="btn sm" data-hmk="${esc(k)}">${icon('plus')}Завести книгу кампании</button><span class="muted small">Книга дает кампании \
        систему, свой стол, хронику и лор.</span></div></div>`;
    return HTM`<div class="camp-hub">${netLine(B)}<div class="row gap camp-acts">${
      // в «Старом интерфейсе» у строки «Персонажи» на широком экране нет «Нового персонажа» — кнопка остается здесь
      G$.Qol && G$.Qol.get('oldUi')
        ? HTM`<button type="button" class="btn sm" data-hnew="${B.id}">${icon('plus')}Новый персонаж</button>`
        : ''
    }<button type="button" class="btn ghost sm" data-htable="${B.id}">${icon('map')}Стол кампании</button>\
      <button type="button" class="btn ghost sm" data-hnet="${B.id}" data-tip="Игроки подключаются из своего приложения">${icon('u-party')}Провести по сети</button>\
      <button type="button" class="btn ghost sm" data-hchron="${B.id}">${icon('journal')}Хроника</button><button type="button" class="btn ghost sm" data-hlore="${B.id}">${icon('spellbook')}Лор</button>\
      <span class="sp"></span><select data-hsys="${B.id}" aria-label="Система кампании"><option value="">Система не задана</option>${sys
        .map(x => `<option value="${x.id}"${B.sys === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
        .join('')}</select>\
      <button type="button" class="btn ghost sm" data-hdate="${B.id}" data-tip="Общая дата для всех персонажей кампании">Дата в игре: ${
        CAMP_CAL[B.id] ? esc(Campaign.dateText(calK(B), CAMP_CAL[B.id])) : 'не задана'
      }</button>\
      <span class="h-morew"><button type="button" class="btn ghost sm h-moreb" data-hmore="1" aria-haspopup="menu" aria-expanded="false" aria-label="Еще: кампания">⋯</button><span class="h-menu" role="menu" hidden>\
      <button type="button" role="menuitem" data-hren="${B.id}">${icon('wizard')}Переименовать кампанию</button>\
      <button type="button" role="menuitem" class="danger-t" data-hdel="${B.id}" data-tip="Книга лора и хроника; персонажи останутся без кампании">${icon('delete')}Удалить кампанию</button></span></span></div></div>`;
  };
  const sysName = id => (sys.find(s => s.id === id) || {}).name || id;
  const ini = n =>
    esc(
      (n || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    );
  const draw = () => {
    const q = normQ(homeState.q.trim());
    let l = list.filter(
      c =>
        (!homeState.camp || (homeState.camp === '-' ? !c.campaign : c.campaign === homeState.camp)) &&
        (!q || smartHit([c.name, c.concept, c.campaign, sysName(c.system)].join(' '), q)) &&
        Kind.ok(homeState, c)
    );
    for (const id of [...sel]) if (!list.some(c => c.id === id)) sel.delete(id);
    l.sort(
      homeState.sort === 'name'
        ? (a, b) => (a.name || '').localeCompare(b.name || '')
        : homeState.sort === 'sys'
          ? (a, b) => sysName(a.system).localeCompare(sysName(b.system))
          : (a, b) => (b.updated || '').localeCompare(a.updated || '')
    );
    // уровень и классы (D&D, PF2e), очки (GURPS), народ — коротко под именем
    const brief = c => {
      const p = c.peek || {},
        S = sys.find(x => x.id === c.system) || {},
        E = ENGINES[S.engine] || {},
        ru = id => (E.ru ? E.ru(id, id) : id);
      const parts = [];
      if (p.lvl && p.cls && p.cls.length) parts.push('ур. ' + p.lvl + ' · ' + p.cls.map(ru).join(' / '));
      else if (p.pts) parts.push(p.pts + ' оч.');
      // народ: переведенный движком (D&D, PF2e) или уже русский; внутренний id (dunmer) не показывается
      const rc = p.race ? ru(p.race) : '';
      if (rc && (E.ru || /[а-яё]/i.test(rc))) parts.push(rc);
      return parts.join(' · ');
    };
    const card = c =>
      HTM`<article class="citem${sel.has(c.id) ? ' sel' : ''}" draggable="true" data-cdrag="${c.id}" data-tip="Перетащи на вкладку кампании, чтобы привязать">\
        <label class="csel" data-tip="Выбрать для действий над несколькими"><input type="checkbox" data-csel="${c.id}"${sel.has(c.id) ? ' checked' : ''} \
        aria-label="Выбрать ${esc(c.name || 'Без имени')}"></label><span class="ava">${c.name ? ini(c.name) : icon('character')}</span><button type="button" class="copen" data-open="${c.id}"><b>${esc(c.name || 'Без имени')}</b>\
        <small>${GURPS4.avClassIco(c)}${Kind.tag(c)}${c.wiz ? '<i class="cdraft">создание не закончено</i> · ' : ''}${c.net ? '<i class="cdraft" data-tip="Персонаж хранится у ведущего. Твои правки уйдут ему при следующем подключении.">копия из сетевой игры</i> · ' : ''}${esc(sysName(c.system))}${brief(c) ? ' · ' + esc(brief(c)) : ''}${c.concept ? ' · ' + esc(c.concept) : ''}${
          c.updated ? ' · изменен ' + new Date(c.updated).toLocaleDateString('ru-RU') : ''
        }</small>\
        </button>
      <details class="camp-m${c.campaign ? '' : ' empty'}"><summary${c.campaign && c.campaign.length > 18 ? ` data-tip="${esc(c.campaign)}"` : ''}>${icon('u-campaign')}<span>${esc(c.campaign || 'Кампания')}</span></summary>\
        <select class="camp" data-camp="${c.id}" data-tip="Кампания персонажа" aria-label="Кампания персонажа">${campOpts(c)}</select></details>\
        <span class="row"><button type="button" class="x" data-dup="${c.id}" data-tip="Сделать копию персонажа" aria-label="Сделать копию персонажа">${icon('copy')}</button><button type="button" class="x" data-del="${c.id}\
        " \
        data-tip="Удалить (можно вернуть из корзины)" aria-label="Удалить (можно вернуть из корзины)">${icon('delete')}</button>\
        </span>${
          petsBy.has(c.id)
            ? `<span class="cpets"><small>Спутники:</small>${petsBy
                .get(c.id)
                .map(x => `<button type="button" class="chip" data-open="${x.id}">${esc(x.name || 'Без имени')}</button>`)
                .join('')}</span>`
            : ''
        }</article>`;
    // создание не закончено — отдельной группой сверху, чтобы черновики не терялись среди готовых персонажей
    const drafts = l.filter(c => c.wiz),
      done = l.filter(c => !c.wiz);
    const groups = [
      ...(drafts.length ? [['Не доделаны', drafts]] : []),
      // группа «Без кампании» — только когда есть и привязанные персонажи: иначе она повторяет «Все»
      ...(homeState.camp || !camps.length || !done.some(c => c.campaign)
        ? [[drafts.length ? 'Персонажи' : null, done]]
        : [...camps.map(k => [k, done.filter(c => c.campaign === k)]), ['Без кампании', done.filter(c => !c.campaign)]]),
    ].filter(([, x]) => x.length);
    Morph.html(
      $('#ctabs'),
      [
        ['', 'Все'],
        ...camps.map(k => [k, k]),
        // «Без кампании» — когда есть кампании: и фильтр, и место, куда перетащить персонажа, чтобы отвязать
        // (в том числе когда привязаны все); вкладки не пропадают и не появляются при перетаскивании
        ...(camps.length ? [['-', 'Без кампании']] : []),
      ]
        .map(
          ([k, n]) =>
            `<button type="button" role="tab" aria-selected="${homeState.camp === k}" class="ctab${homeState.camp === k ? ' on' : ''}" data-ctab="${esc(k)}">${esc(n)}${
              k && k !== '-' ? ` <small>${list.filter(c => c.campaign === k).length}</small>` : ''
            }</button>`
        )
        .join('') +
        `<button type="button" class="ctab add" data-cnew="1" data-tip="Новая кампания" aria-label="Новая кампания">${icon('plus')}</button>` +
        (trash.length && !oldUi
          ? `<button type="button" class="ctab ctrash" id="hTrash">${icon('delete')}Корзина <small>${trash.length}</small></button>`
          : '')
    );
    Morph.html($('#chub'), hub());
    Morph.html(
      $('#cbatch'),
      sel.size
        ? HTM`<div class="hbatch row gap"><b>Выбрано: ${sel.size}</b><select data-bcamp="1" data-tip="Привязать выбранных к кампании" aria-label="Привязать выбранных к кампании">\
          <option value="">В кампанию…</option>${camps
            .map(k => `<option value="${esc(k)}">${esc(k)}</option>`)
            .join('')}<option value="-">Убрать из кампании</option><option value="__new">+ Новая кампания…</option></select>\
          <button type="button" class="btn ghost sm" data-bexp="1">${icon('export')}Сохранить в файлы</button>\
          <button type="button" class="btn ghost sm" data-bdel="1">${icon('delete')}Удалить</button>\
          <button type="button" class="btn ghost sm" data-ball="1">Выбрать всех в списке</button>\
          <button type="button" class="btn ghost sm" data-bclr="1">Снять выбор</button></div>`
        : ''
    );
    shown = l.map(c => c.id);
    Morph.html(
      $('#clist'),
      groups
        .map(([k, x]) => (k ? `<h3 class="lvl">${esc(k)} <span class="badge">${x.length}</span></h3>` : '') + x.map(card).join(''))
        .join('') ||
        `<p class="muted">${
          list.length
            ? homeState.camp && homeState.camp !== '-' && !homeState.q.trim()
              ? 'В этой кампании пока никого. Создай персонажа или перетащи готового на вкладку кампании.'
              : 'Никого не нашлось.'
            : 'Пока никого. Создай персонажа или перетащи сюда файл .json, .gcs или .xml.'
        }</p>`
    );
  };
  let shown = [];
  // список кампаний у карточки: только существующие; кампания другой системы недоступна; в конце — новая
  const campSys = k => {
    const cb = Lore.byName(k),
      B = cb && Lore.book(cb.id);
    return (B && B.sys) || '';
  };
  const campOpts = c =>
    [
      `<option value=""${c.campaign ? '' : ' selected'}>Без кампании</option>`,
      ...camps.map(k => {
        const s2 = campSys(k),
          bad = s2 && s2 !== c.system;
        return `<option value="${esc(k)}"${c.campaign === k ? ' selected' : ''}${bad ? ' disabled' : ''}>${esc(k)}${
          bad ? ' (другая система: ' + esc(sysName(s2)) + ')' : ''
        }</option>`;
      }),
      '<option value="__new">+ Новая кампания…</option>',
    ].join('');
  // новая кампания по имени: если такая уже есть (без учета регистра и «ё») — берется она; система — от персонажа
  const newCamp = async sysId => {
    const n = (await askText('Название новой кампании')) || '';
    if (!n.trim()) return null;
    const ex = camps.find(k => normQ(k) === normQ(n.trim()));
    if (ex) return ex;
    Lore.newCampaign(n.trim(), sysId || undefined);
    await Lore.flush();
    return n.trim();
  };
  // «Старый интерфейс» (Удобства, решение автора 13.12.2026): прежняя главная с блоками «Главное» и «Инструменты»
  if (oldUi) {
    // «Инструменты» сворачиваются; свернутое состояние запоминается
    let toolsOpen = true;
    try {
      toolsOpen = localStorage.getItem('vtt:homeTools') !== '0';
    } catch (e) {
      /* без запоминания */
    }
    Morph.html(
      v,
      HTM`<div class="home">
      <h1 class="sr-only">VTT Workshop: главная</h1>
      <section class="blk"><div class="row between gap h-head"><h2>Персонажи <span class="badge">${list.length}</span>\
        </h2><span class="row gap h-acts"><button type="button" class="btn h-newb" data-pick="new">${icon('plus')}Новый персонаж</button><button type="button" class="btn ghost" id="imp" data-tip="Открыть файл персонажа. ${FORMATS}. Файл можно и перетащить на \
        этот экран">${icon('import')}Импорт</button><button type="button" class="btn ghost" id="impMany" data-tip="Загрузить сразу \
        много персонажей: несколько файлов или папку. ${FORMATS}. Пачку файлов или папку можно и перетащить на этот экран">${icon('import')}Загрузить несколько</button><button type="button" class="btn ghost" id="bkMake">${icon('export')}Резервная копия</button>\
        <button type="button" class="btn ghost" id="bkLoad">${icon('update')}Восстановить из копии</button>${
          trash.length
            ? `<button type="button" class="btn ghost" id="hTrash">${icon('delete')}Корзина <span class="badge">${trash.length}</span></button>`
            : ''
        }<span class="h-morew"><button type="button" class="btn ghost h-moreb" data-hmore="1" aria-haspopup="menu" aria-expanded="false" data-tip="Импорт, загрузка нескольких, резервная копия" aria-label="Еще действия">⋯</button><span class="h-menu" role="menu" hidden><button type="button" role="menuitem" data-hproxy="imp">${icon('import')}Импорт</button><button type="button" role="menuitem" data-hproxy="impMany">${icon('import')}Загрузить несколько</button><button type="button" role="menuitem" data-hproxy="bkMake">${icon('export')}Резервная копия</button><button type="button" role="menuitem" data-hproxy="bkLoad">${icon('update')}Восстановить из копии</button></span></span></span></div>
      <div class="hfilter frow">\
        <input id="hq" type="search" aria-label="Поиск персонажей" placeholder="Поиск по имени, концепции, кампании" value="${esc(homeState.q)}"><select id="hsort" aria-label="Порядок персонажей">\
        <option value="date">Сначала недавние</option><option value="name">По имени</option><option value="sys">По системе</option>\
        </select>${Kind.sel(homeState, list)}</div><div class="ctabs" id="ctabs" role="tablist" aria-label="Кампании"></div><div id="chub"></div><div id="cbatch"></div>
      <div class="clist" id="clist">\
        </div></section>
      <section class="blk"><h2>Главное</h2><div class="sgrid tiles h-main"><button type="button" class="sys" data-pick="new">${icon('wizard')}\
        <b>Новый \
        персонаж</b>\
        <small>Выбери систему. Пошаговое создание с проверкой правил.</small></button>
        <button type="button" class="sys" data-go2="table">${icon('map')}<b>Стол</b>\
        <small>Карта, токены, стены, свет, туман войны и бой. Для игроков — отдельное окно на второй экран.</small></button>
        <button type="button" class="sys" \
        data-go2="lore">${icon('journal')}<b>Лор и кампании</b>\
        <small>Миры и кампании: места, НИП, фракции, сессии, раздаточные материалы. Можно показывать игрокам на втором экране.</small>\
        </button>
        <button type="button" class="sys" data-go2="net">${icon('u-party')}<b>Сетевая игра</b><small>Провести игру для игроков по сети или подключиться к ведущему</small></button></div></section>
      <section class="blk"><details class="h-tools" id="hTools"${toolsOpen ? ' open' : ''}><summary><h2>Инструменты</h2></summary><div class="sgrid tiles">
        <button type="button" class="sys" data-pick="builder">${icon('template')}<b>Пустой бланк</b>\
        <small>Выбери систему. Собери лист под себя, распечатай или сохрани PDF с полями.</small>\
        </button>
        <button type="button" class="sys" data-sndopen="1">${icon('u-music')}<b>Музыка</b><small>Плейлисты, обстановка и эффекты: загрузи свои файлы и собери плейлисты.</small></button>
        <button type="button" class="sys" data-go2="maps">${icon('u-builder-map')}<b>Картограф</b>\
        <small>Карты мира и регионов, боевые карты и подземелья. Сохраняются картинкой или переносятся на стол.</small></button>
        <button type="button" class="sys" data-go2="tokens">${icon('character')}<b>Мастерская токенов</b>\
        <small>Токен из любой картинки: форма, рамка, фон, оттенок и подпись. Сохраняется картинкой, персонажу или в библиотеку.</small>\
        </button>
        <button type="button" class="sys" id="hComp">${icon('search')}<b>Компендиум</b><small>Поиск по правилам, пакетам и своим правилам. Открывается \
        из любого места: Ctrl+Q.</small>\
        </button>
        <button type="button" class="sys" data-qol="tables">${icon('dice')}<b>Таблицы</b><small>Случайные таблицы ведущего: встречи, добыча, погода, слухи. Итог броска уходит в чат.</small></button>
        <button type="button" class="sys" data-go2="mass">${icon('shield')}<b>Массовый бой</b><small>Армии, сила отрядов, стратегии и раунды \
        боя по GURPS Mass Combat.</small>\
        </button>
        <button type="button" class="sys" data-foe="1">${icon('shield')}<b>Конструктор врагов</b><small>Враг GURPS или АвПП из расы и шаблона: звери, нежить, бойцы.</small></button>
        <button type="button" class="sys" data-go2="gurps">${icon('spellbook')}<b>Мастерская GURPS</b>\
        <small>Свои черты, навыки, заклинания и снаряжение для GMentor и GCS.</small></button>
        <button type="button" class="sys" data-go2="systems">${icon('package')}<b>Системы и пакеты</b>\
        <small>Установленные системы, пакеты контента, папка своих правил.</small></button></div></details></section></div>`
    );
    $('#hTools').addEventListener('toggle', e => {
      try {
        localStorage.setItem('vtt:homeTools', e.target.open ? '1' : '0');
      } catch (err) {
        /* без запоминания */
      }
    });
  } else {
    // главная — это общее меню, открытое на месте (app-menu.js): разделы сверху, у «Персонажей» подразделы — вкладки кампаний
    const MM = G$.MainMenu,
      mmHtml = MM ? MM.homeHtml() : '',
      rosterOn = !MM || MM.homeSec === 'roster';
    // порядок блоков списка (15.12.2026): вкладки кампаний → сведения о выбранной кампании → «Персонажи» и действия →
    // поиск и порядок → действия над выбранными → список (поиск — сразу над списком, сведения — под своей вкладкой)
    Morph.html(
      v,
      HTM`<div class="home mnuh">
      <h1 class="sr-only">VTT Workshop: главная</h1>${mmHtml}
      <section class="blk h-roster" id="hRoster"${rosterOn ? '' : ' hidden'}><div class="ctabs mnu-subs" id="ctabs" role="tablist" aria-label="Кампании"></div><div id="chub"></div>\
        <div class="row between gap h-head"><h2>Персонажи <span class="badge">${list.length}</span>\
        </h2><span class="row gap h-acts"><button type="button" class="btn h-newb" data-pick="new">${icon('plus')}Новый персонаж</button><button type="button" class="btn ghost" id="imp" data-tip="Открыть файл персонажа. ${FORMATS}. Файл можно и перетащить на \
        этот экран">${icon('import')}Импорт</button><button type="button" class="btn ghost" id="impMany" data-tip="Загрузить сразу \
        много персонажей: несколько файлов или папку. ${FORMATS}. Пачку файлов или папку можно и перетащить на этот экран">${icon('import')}Загрузить несколько</button><button type="button" class="btn ghost" id="bkMake">${icon('export')}Резервная копия</button>\
        <button type="button" class="btn ghost" id="bkLoad">${icon('update')}Восстановить из копии</button><span class="h-morew"><button type="button" class="btn ghost h-moreb" data-hmore="1" aria-haspopup="menu" aria-expanded="false" data-tip="Импорт, загрузка нескольких, резервная копия" aria-label="Еще действия">⋯</button><span class="h-menu" role="menu" hidden><button type="button" role="menuitem" data-hproxy="imp">${icon('import')}Импорт</button><button type="button" role="menuitem" data-hproxy="impMany">${icon('import')}Загрузить несколько</button><button type="button" role="menuitem" data-hproxy="bkMake">${icon('export')}Резервная копия</button><button type="button" role="menuitem" data-hproxy="bkLoad">${icon('update')}Восстановить из копии</button></span></span></span></div>
      <div class="hfilter frow">\
        <input id="hq" type="search" aria-label="Поиск персонажей" placeholder="Поиск по имени, концепции, кампании" value="${esc(homeState.q)}"><select id="hsort" aria-label="Порядок персонажей">\
        <option value="date">Сначала недавние</option><option value="name">По имени</option><option value="sys">По системе</option>\
        </select>${Kind.sel(homeState, list)}</div><div id="cbatch"></div>
      <div class="clist" id="clist">\
        </div></section></div>`
    );
  }
  $('#hsort').value = homeState.sort;
  if (homeState.camp && homeState.camp !== '-' && !camps.includes(homeState.camp)) homeState.camp = '';
  // вкладки «Без кампании» нет, пока нет кампаний (она совпала бы со «Все») — показывается «Все»
  if (homeState.camp === '-' && !camps.length) homeState.camp = '';
  draw();
  // поиск: список перерисовывается через 120 мс после последней буквы, а не на каждую
  let hqT = 0;
  $('#hq').oninput = e => {
    homeState.q = e.target.value;
    clearTimeout(hqT);
    hqT = setTimeout(() => {
      saveHomeUi(homeState);
      if ($('#clist')) draw();
    }, 120);
  };
  $('.hfilter').onchange = e => {
    if (e.target.tagName === 'SELECT') homeState[e.target.id === 'hkind' ? 'kind' : 'sort'] = e.target.value;
    saveHomeUi(homeState);
    draw();
  };
  // привязка персонажа к кампании: системы должны совпадать (кампания без системы получает систему персонажа)
  const bind = async (cid, name, quiet) => {
    const c = await api.charLoad(cid);
    if (!c) return false;
    name = (name || '').trim();
    const cb = name && Lore.byName(name),
      B = cb && Lore.book(cb.id);
    if (B && B.sys && B.sys !== c.system) {
      toast(
        `${c.name || 'Персонаж'}: нельзя — кампания «${name}» идет по системе «${sysName(B.sys)}», а персонаж — «${sysName(c.system)}»`,
        'bad'
      );
      return false;
    }
    if (B && !B.sys) {
      B.sys = c.system;
      Lore.save();
    }
    c.campaign = name;
    if (B) c.campId = B.id;
    else delete c.campId;
    await Chars.save(c);
    if (!quiet) toast(name ? `${c.name || 'Персонаж'} → кампания «${name}»` : 'Убран из кампании');
    return true;
  };
  // пакетный импорт — в char-import.js (importBatch): окно с ходом загрузки и сводкой
  const importBatch = (files, info) => importBatch0({ list, render, go, ensureTpl, sysName }, files, info);
  // файлы из перетаскивания: отдельные и папки (с вложенными, до 4 уровней), не больше BATCH_MAX
  const dropFiles = async dt => {
    const out = [],
      info = { over: 0, other: 0 };
    const add = async f => {
      if (!/\.(json|gcs|xml)$/i.test(f.name)) {
        out.push({ name: f.name, err: 'формат не распознан' });
        return;
      }
      if (out.length >= BATCH_MAX) return void info.over++;
      try {
        out.push({ name: f.name, text: (await f.text()).replace(/^\ufeff/, '') });
      } catch (err) {
        out.push({ name: f.name, err: 'ошибка чтения файла' });
      }
    };
    const fileOf = en => new Promise(res => en.file(res, () => res(null)));
    const walk = async (en, depth) => {
      if (en.isFile) {
        const f = await fileOf(en);
        if (!f) return out.push({ name: en.name, err: 'ошибка чтения файла' });
        // в папке прочие файлы (картинки, заметки) не считаются ошибкой — только числом в сводке
        if (depth && !/\.(json|gcs|xml)$/i.test(f.name)) return void info.other++;
        return add(f);
      }
      if (!en.isDirectory || depth > 4) return;
      const rd = en.createReader();
      for (;;) {
        const part = await new Promise(res => rd.readEntries(res, () => res([])));
        if (!part.length) break;
        for (const x of part.sort((a, b) => a.name.localeCompare(b.name))) await walk(x, depth + 1);
      }
    };
    const ens = [...(dt.items || [])].map(x => x.webkitGetAsEntry && x.webkitGetAsEntry()).filter(Boolean);
    if (ens.length) for (const en of ens) await walk(en, 0);
    else for (const f of [...dt.files]) await add(f);
    return { files: out, info, dir: ens.some(x => x.isDirectory) };
  };
  // удаление — в корзину: персонаж целиком ложится в kv home:trash, потом стирается
  const toTrash = async (id, batch) => {
    const c = await api.charLoad(id);
    if (!c) return;
    const l = await trashGet();
    l.unshift({ at: Date.now(), c, batch });
    await trashPut(l);
    await api.charDelete(id);
  };
  // возврат из корзины по id (кнопка «Вернуть» в сообщении об удалении)
  const fromTrash = async ids => {
    const l = await trashGet();
    let n = 0;
    for (const id of ids) {
      const i = l.findIndex(x => x.c && x.c.id === id);
      if (i < 0) continue;
      await Chars.save(l[i].c);
      l.splice(i, 1);
      n++;
    }
    await trashPut(l);
    if (n) toast(n > 1 ? `Возвращено: ${n}` : 'Персонаж возвращен');
    if (state.view === 'home') render();
  };
  const trashDlg = async () => {
    const l = await trashGet();
    const box = Rules.modal(
      HTM`<h2>Корзина</h2><p class="muted">Удаленные персонажи хранятся ${TRASH_DAYS} дней (не больше ${TRASH_MAX}).</p>${
        l.length
          ? HTM`<ul class="htrash">${l
              .map(
                (x, i) =>
                  HTM`<li class="row gap between"><span><b>${esc(x.c.name || 'Без имени')}</b> <small class="muted">${esc(sysName(x.c.system))}${
                    x.c.campaign ? ' · ' + esc(x.c.campaign) : ''
                  } · удален ${new Date(x.at).toLocaleDateString('ru-RU')}</small></span><span class="row gap">\
                    <button type="button" class="btn sm" data-trback="${i}">Вернуть</button><button type="button" class="btn ghost sm" data-trkill="${i}">Удалить навсегда</button></span></li>`
              )
              .join('')}</ul><div class="row gap"><button type="button" class="btn ghost sm" data-trall="1">Очистить корзину</button></div>`
          : '<p class="muted">Корзина пуста.</p>'
      }`,
      'wide'
    );
    box.onclick = async ev => {
      const t = ev.target.closest('button');
      if (!t) return;
      if (t.dataset.trback !== undefined) {
        const x = l[Number(t.dataset.trback)];
        if (!x) return;
        const c = x.c;
        if (await api.charLoad(c.id)) c.id = uid();
        await Chars.save(c);
        l.splice(Number(t.dataset.trback), 1);
        await trashPut(l);
        $('#mdl').remove();
        toast('Персонаж возвращен: ' + (c.name || 'без имени'));
        return render();
      }
      if (t.dataset.trkill !== undefined) {
        const x = l[Number(t.dataset.trkill)];
        if (!x || !(await askOk(`Удалить «${x.c.name || 'Без имени'}» навсегда? Вернуть его будет нельзя.`, 'Удалить навсегда'))) return;
        l.splice(Number(t.dataset.trkill), 1);
        await trashPut(l);
        $('#mdl').remove();
        return l.length ? trashDlg() : render();
      }
      if (t.dataset.trall) {
        if (!(await askOk(`Удалить навсегда всех из корзины (${l.length})? Вернуть их будет нельзя.`, 'Удалить навсегда'))) return;
        await trashPut([]);
        $('#mdl').remove();
        return render();
      }
    };
  };
  const isFiles = e => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  v.ondragleave = e => {
    if (isFiles(e) && !v.contains(e.relatedTarget)) $$('.home.fdrop', v).forEach(x => x.classList.remove('fdrop'));
  };
  v.ondragstart = e => {
    const a = e.target.closest('[data-cdrag]');
    if (a && e.target.tagName !== 'INPUT') e.dataTransfer.setData('text/char', a.dataset.cdrag);
  };
  v.ondragover = e => {
    if (!$('.home', v)) return;
    // файлы с диска: импорт по отпусканию
    if (isFiles(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      $('.home', v).classList.add('fdrop');
      return;
    }
    const t = e.target.closest('[data-ctab]');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (t && t.dataset.ctab !== '') {
      e.preventDefault();
      t.classList.add('drop');
    }
  };
  v.ondrop = async e => {
    if (!$('.home', v)) return;
    if (isFiles(e)) {
      e.preventDefault();
      $$('.home.fdrop', v).forEach(x => x.classList.remove('fdrop'));
      // один файл — как кнопка «Импорт»; несколько или папка — пакетом со сводкой
      const D = await dropFiles(e.dataTransfer);
      if (D.files.length + D.info.over > 1 || D.dir) {
        if (D.files.length) await importBatch(D.files, D.info);
        else toast(`В папке нет файлов персонажей. ${FORMATS}`, 'bad');
        return;
      }
      const f = D.files[0];
      if (!f) return;
      if (f.err) return toast(`«${f.name}»: ${f.err === 'формат не распознан' ? 'это не персонаж' : f.err}. ${FORMATS}`, 'bad');
      if (await importFile(f, list)) render();
      return;
    }
    const t = e.target.closest('[data-ctab]'),
      id = e.dataTransfer.getData('text/char');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (!t || !id || t.dataset.ctab === '') return;
    e.preventDefault();
    if (await bind(id, t.dataset.ctab === '-' ? '' : t.dataset.ctab)) render();
  };
  v.onchange = async e => {
    const t = e.target;
    if (t.dataset.hsys) {
      Lore.book(t.dataset.hsys).sys = t.value;
      Lore.save();
      return draw();
    }
    if (t.dataset.csel) {
      t.checked ? sel.add(t.dataset.csel) : sel.delete(t.dataset.csel);
      return draw();
    }
    if (t.dataset.bcamp) {
      let k = t.value;
      if (!k) return;
      const ids = [...sel],
        S0 = new Set(ids.map(id => (list.find(c => c.id === id) || {}).system));
      if (k === '__new') k = await newCamp(S0.size === 1 ? [...S0][0] : '');
      if (!k) return draw();
      let ok = 0;
      for (const id of ids) if (await bind(id, k === '-' ? '' : k, true)) ok++;
      toast(k === '-' ? `Убраны из кампании: ${ok}` : `В кампанию «${k}»: ${ok} из ${ids.length}`);
      sel.clear();
      return render();
    }
    if (!t.dataset.camp) return;
    let k = t.value;
    if (k === '__new') {
      const c = list.find(x => x.id === t.dataset.camp);
      k = await newCamp(c && c.system);
      if (k === null) return draw();
    }
    await bind(t.dataset.camp, k);
    return render();
  };
  // меню «⋯» (узкий экран): импорт, загрузка нескольких, резервная копия — те же кнопки строки «Персонажи»
  // у каждой «⋯» свое меню (строка «Персонажи», блок кампании): меню — соседнее с кнопкой
  const hMenu = (open, mb = $('[data-hmore]', v)) => {
    const m = mb && mb.parentElement.querySelector('.h-menu');
    if (!m || !mb) return;
    m.hidden = !open;
    mb.setAttribute('aria-expanded', String(open));
    if (open) {
      const f = m.querySelector('button');
      if (f) f.focus({ preventScroll: true });
    }
  };
  // обработчики документа — один раз на все перерисовки главной
  if (!hMenuBound) {
    hMenuBound = true;
    const shut = () =>
      document.querySelectorAll('.h-menu:not([hidden])').forEach(m => {
        m.hidden = true;
        const mb = m.parentElement.querySelector('[data-hmore]');
        if (mb) mb.setAttribute('aria-expanded', 'false');
      });
    document.addEventListener(
      'keydown',
      e => {
        if (e.key !== 'Escape' || !(e.target.closest && e.target.closest('.h-menu'))) return;
        e.stopPropagation();
        const mb = e.target.closest('.h-morew').querySelector('[data-hmore]');
        shut();
        if (mb) mb.focus();
      },
      true
    );
    document.addEventListener(
      'pointerdown',
      e => {
        if (!(e.target.closest && e.target.closest('.h-morew'))) shut();
      },
      true
    );
  }
  v.onclick = async e => {
    let b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hmore) return hMenu(b.parentElement.querySelector('.h-menu').hidden, b);
    // пункт меню «⋯» с действием — меню закрывается, действие идет дальше
    if (b.getAttribute('role') === 'menuitem' && !b.dataset.hproxy) hMenu(false, b.closest('.h-morew').querySelector('[data-hmore]'));
    if (b.dataset.hproxy) {
      hMenu(false, b.closest('.h-morew').querySelector('[data-hmore]'));
      const t = $('#' + b.dataset.hproxy, v);
      return t && t.click();
    }
    if (b.dataset.ctab !== undefined) {
      homeState.camp = b.dataset.ctab;
      saveHomeUi(homeState);
      return draw();
    }
    if (b.dataset.bclr) {
      sel.clear();
      return draw();
    }
    if (b.dataset.ball) {
      shown.forEach(id => sel.add(id));
      return draw();
    }
    if (b.dataset.bexp) {
      let n = 0;
      for (const id of [...sel]) {
        const c = cleanChar(await api.charLoad(id));
        if (c && (await api.charExport(c, G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null))) n++;
      }
      return toast(`Сохранено в файлы: ${n} из ${sel.size}`);
    }
    if (b.dataset.bdel) {
      const L = list.filter(c => sel.has(c.id));
      // удаление обратимо (корзина), всегда с вопросом (что пропадет насовсем — в нем же); «Вернуть» и Ctrl+Z возвращают
      if (!L.length) return;
      const over = (await trashGet()).length + L.length - TRASH_MAX,
        who = L.length > 1 ? `персонажей (${L.length})` : `«${L[0].name || 'Без имени'}»`;
      if (
        !(await askOk(
          L.length > TRASH_MAX
            ? `Убрать ${who} в корзину? Она хранит ${TRASH_MAX} персонажей, эта пачка ляжет целиком: вернуть можно всех, пока не удалишь следующих. Потом останутся последние ${TRASH_MAX}.`
            : over > 0
              ? `Убрать ${who} в корзину? Она почти полна: самые старые записи в ней (${over}) удалятся насовсем.`
              : `Убрать ${who} в корзину? ${L.length > 1 ? 'Их' : 'Его'} можно будет вернуть оттуда ${TRASH_DAYS} дней.`,
          'В корзину'
        ))
      )
        return;
      const pg = G$.Pets ? await G$.Pets.ownerGone(L.map(c => c.id)) : [];
      if (!pg) return;
      const batch = Date.now().toString(36);
      for (const id of [...L.map(c => c.id), ...pg]) await toTrash(id, batch);
      sel.clear();
      toastUndo(`Удалено: ${L.length}.`, () => fromTrash([...L.map(c => c.id), ...pg]));
      return render();
    }
    if (b.id === 'hTrash') return trashDlg();
    if (b.dataset.cnew) {
      const n = await askText('Название кампании');
      if (!n) return;
      const nb = Lore.byName(n.trim()) ? null : Lore.newCampaign(n.trim());
      homeState.camp = n.trim();
      saveHomeUi(homeState);
      await render();
      // новая кампания: сразу предложить дату в игре (окно можно закрыть — дата задается позже кнопкой «Задать дату»)
      if (nb) await dateDlg(nb);
      return;
    }
    if (b.dataset.hdate) {
      const B = Lore.book(b.dataset.hdate);
      return B ? dateDlg(B) : undefined;
    }
    if (b.dataset.hmk) {
      Lore.newCampaign(b.dataset.hmk);
      await Lore.relink();
      return render();
    }
    if (b.dataset.htable) return go('table', { tableCamp: b.dataset.htable });
    if (b.dataset.hnet) {
      if (G$.Net) G$.Net.prefer(b.dataset.hnet);
      return go('net');
    }
    if (b.dataset.hchron) return go('chron', { chronBook: b.dataset.hchron });
    if (b.dataset.hlore) return go('lore', { loreBook: b.dataset.hlore, lorePage: null });
    // переименовать кампанию: имя книги, у персонажей — по номеру книги (Lore.relink)
    if (b.dataset.hren) {
      const B = Lore.book(b.dataset.hren);
      if (!B) return;
      const n = ((await askText('Новое название кампании', B.name)) || '').trim();
      if (!n || n === B.name) return;
      if (Lore.byName(n)) return toast('Кампания с таким названием уже есть', 'bad');
      B.name = n;
      await Lore.flush();
      Lore.save();
      await Lore.flush();
      await Lore.relink();
      homeState.camp = n;
      saveHomeUi(homeState);
      toast('Кампания переименована');
      return render();
    }
    // удалить кампанию: книга лора с хроникой — после автокопии; персонажи остаются, без кампании
    if (b.dataset.hdel) {
      const B = Lore.book(b.dataset.hdel);
      if (!B) return;
      const mine = list.filter(c => c.campId === B.id || (!c.campId && c.campaign === B.name));
      if (
        !(await askOk(
          `Удалить кампанию «${B.name}»? Удалятся ее книга лора и хроника${(B.pages || []).length ? ` (страниц: ${B.pages.length})` : ''}. ` +
            (mine.length ? `Персонажи (${mine.length}) останутся — без кампании. ` : '') +
            'Перед удалением приложение сделает автокопию всех данных — из нее кампанию можно вернуть (Настройки, «Автокопии»).'
        ))
      )
        return;
      if (api.bakAuto) await api.bakAuto().catch(() => null);
      for (const x of mine) {
        const c = await api.charLoad(x.id);
        if (!c) continue;
        delete c.campId;
        c.campaign = '';
        await Chars.save(c);
      }
      Lore.dropBook(B.id);
      await Lore.flush();
      homeState.camp = '';
      saveHomeUi(homeState);
      toast('Кампания удалена. Вернуть можно из автокопии');
      return render();
    }
    // «Новый персонаж» строки «Персонажи» на вкладке кампании — сразу в эту кампанию (своей кнопки в блоке кампании нет)
    const campNew =
      b.dataset.hnew ||
      (b.classList.contains('h-newb') && homeState.camp && homeState.camp !== '-' && (Lore.byName(homeState.camp) || {}).id);
    if (campNew && Lore.book(campNew)) {
      const B = Lore.book(campNew);
      // у системы кампании есть сеттинги (GURPS → АвПП с расами и классами): выбор между ней и ее сеттингами
      if (B.sys && !sys.some(y => y.base === B.sys)) return newChar(B.sys, B, markFresh);
      state.newCamp = B.id;
      state.pickOnly = B.sys || '';
      b = $('[data-pick="new"]', v);
    }
    if (b.dataset.open) {
      state.step = 'name';
      return go('char', { charId: b.dataset.open, tab: 'sheet' });
    }
    if (b.dataset.pick) {
      const kind = b.dataset.pick;
      const box = Rules.modal(
        HTM`<h2>${kind === 'new' ? 'Новый персонаж' : 'Пустой бланк'}: система</h2><div class="sgrid tiles">${[
          ...sys.filter(x => !x.base),
          ...sys.filter(x => x.base && !sys.some(y => y.id === x.base)),
        ]
          .flatMap(x => [x, ...sys.filter(y => y.base === x.id)])
          .filter(x => !state.pickOnly || x.id === state.pickOnly || x.base === state.pickOnly)
          .map(
            x =>
              HTM`<button type="button" class="sys${x.base ? ' sub' : ''}" data-sysgo="${x.id}"${ENGINES[x.engine] || kind === 'builder' ? '' : ' disabled'}>${icon(x.base ? 'map' : 'package')}\
                <b>${esc(x.name)}</b>\
                ${SYS_ABOUT[x.id] ? `<span class="sys-d">${SYS_ABOUT[x.id]}</span>` : ''}<small>${
                  x.base ? 'сеттинг для ' + esc((sys.find(y => y.id === x.base) || {}).name || x.base) + ' · ' : ''
                }версия ${esc(x.version)}\
                ${ENGINES[x.engine] ? '' : ' · расчеты этой системы не подключены'}</small>\
                </button>`
          )
          .join('')}\
          </div>\
          ${kind === 'new' ? SYS_IMP() : ''}<p class="muted">Другие системы ставятся в «Системы и пакеты».</p>`,
        'wide syspick'
      );
      state.pickOnly = '';
      box.onclick = ev => {
        // импорт сразу при создании (замечание автора 20.12.2026): те же «Импорт» и «Загрузить несколько», что на главной
        const im = ev.target.closest('[data-sysimp]'),
          ib = im && document.getElementById(im.dataset.sysimp);
        if (im) return void ($('#mdl').remove(), (state.newCamp = null), ib && ib.click());
        const t = ev.target.closest('[data-sysgo]');
        if (!t) return;
        $('#mdl').remove();
        const cb = state.newCamp && Lore.book(state.newCamp);
        state.newCamp = null;
        return kind === 'new' ? newChar(t.dataset.sysgo, cb, markFresh) : openBuilder(t.dataset.sysgo);
      };
      return;
    }
    if (b.dataset.new) return newChar(b.dataset.new, null, markFresh);
    if (b.dataset.builder) return openBuilder(b.dataset.builder);
    if (b.dataset.foe) return G$.FoeMaker && G$.FoeMaker.open();
    // «Стол» с главной (плитка «Играть» и прежняя плитка) — через выбор кампании, как из меню (prep.js)
    if (b.dataset.go2 === 'table' && G$.Prep && G$.Prep.table) return G$.Prep.table();
    if (b.dataset.go2) return go(b.dataset.go2);
    if (b.id === 'hComp') return Rules.compendium();
    if (b.dataset.del) {
      const c = list.find(x => x.id === b.dataset.del);
      // удаление обратимо (корзина), но все равно спрашиваем: случайный щелчок не должен убирать персонажа (просьба автора)
      if (
        !c ||
        !(await askOk(`Убрать «${c.name || 'Без имени'}» в корзину? Его можно будет вернуть оттуда ${TRASH_DAYS} дней.`, 'В корзину'))
      )
        return;
      // спутники хозяина: вместе с ним в корзину или отдельными персонажами (pets.js)
      const pg = G$.Pets ? await G$.Pets.ownerGone([c.id]) : [];
      if (!pg) return;
      for (const id of [c.id, ...pg]) await toTrash(id);
      toastUndo('Персонаж удален: ' + (c.name || 'без имени') + '.', () => fromTrash([c.id, ...pg]));
      return render();
    }
    if (b.dataset.dup) {
      const c = await api.charLoad(b.dataset.dup);
      const n = cleanChar(clone(c), true);
      n.id = uid();
      // спутники остаются у прежнего хозяина
      delete n.petIds;
      n.name = copyName(
        n.name,
        list.map(x => x.name)
      );
      await Chars.save(n);
      return render();
    }
    if (b.id === 'impMany') {
      const how = await choose(
        'Загрузить несколько',
        `Отдельные файлы или папку целиком (с вложенными папками), до ${BATCH_MAX} файлов. ${FORMATS}.`,
        [
          ['files', 'Выбрать файлы', true],
          ['dir', 'Выбрать папку'],
          ['', 'Отмена'],
        ]
      );
      if (!how) return;
      const r = await api.openTexts(['json', 'gcs', 'xml'], how === 'dir', BATCH_MAX);
      if (!r) return;
      if (!r.files.length) return toast(`${how === 'dir' ? 'В папке' : 'Среди выбранных'} нет файлов персонажей. ${FORMATS}`, 'bad');
      await importBatch(r.files, r);
      return;
    }
    if (b.id === 'imp') {
      const f = await api.openText(['json', 'gcs', 'xml']);
      if (!f) return;
      // импорт кнопкой — один файл: новый персонаж сразу открывается (не надо искать его в списке)
      const before = new Set(list.map(x => x.id));
      if (!(await importFile(f, list))) return;
      const nu = list.find(x => !before.has(x.id));
      if (nu) {
        // файл с неполными данными может не открыться листом — тогда персонаж остается в списке, как раньше
        try {
          return await go('char', { charId: nu.id, tab: 'sheet', char: null });
        } catch (err) {
          console.warn('импорт: лист не открылся', err);
          return go('home');
        }
      }
      return render();
    }
    if (b.id === 'bkMake') {
      const f = await api.backupMake();
      if (f) toast('Копия сохранена: ' + f);
    }
    if (b.id === 'bkLoad') {
      const r = await api.backupRestore();
      if (r) {
        // лор, стол и их части в памяти устарели: без перезагрузки следующее сохранение затерло бы восстановленное
        const msg = `Восстановлено: персонажей ${r.chars}, макетов ${r.tpls}${r.tplSkip ? ` (свои новее, оставлены: ${r.tplSkip})` : ''}`;
        try {
          sessionStorage.setItem('vtt:afterReload', msg);
        } catch (e) {
          toast(msg);
        }
        location.reload();
      }
    }
  };
}
export { home, importChar };
